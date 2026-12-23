import { addDaysIso, formatTurkishDate, isWeekend } from './dates'
import { loadByPsychologist } from './fairness'
import {
  bookingTimes,
  buildOccupancy,
  comboGapBadge,
  comboGapMinutes,
  comboPairAllowed,
  comboWiscFirst,
  eligiblePsychologists,
  facultyAllows,
  fairnessPoolFor,
  isFree,
  slotsForPsychologist,
  timeToMinutes,
} from './schedule'
import type {
  CandidateBooking,
  DoctorRule,
  PsychologistId,
  RankedBooking,
  SearchOptions,
  SlotRecord,
  TestType,
} from './types'
import {
  COMBO_TEST_TYPE,
  PSYCHOLOGIST_LABELS,
  PSYCHOLOGIST_SHORT,
  TEAM_WISC_R_SLOTS,
  WISC_R_CPT_POOL,
} from './types'

function psychologistsForSearch(options: SearchOptions): PsychologistId[] {
  if (options.testType === COMBO_TEST_TYPE) {
    if (options.psychologistFilter === 'all' || options.psychologistFilter === 'gulcin') {
      return [...WISC_R_CPT_POOL]
    }
    return WISC_R_CPT_POOL.includes(options.psychologistFilter) ? [options.psychologistFilter] : []
  }

  const eligible = eligiblePsychologists(options.testType)
  if (options.psychologistFilter === 'all') return eligible
  return eligible.includes(options.psychologistFilter) ? [options.psychologistFilter] : []
}

function findWiscRCptCandidates(slots: SlotRecord[], options: SearchOptions): CandidateBooking[] {
  const occupancy = buildOccupancy(slots)
  const psychologists = psychologistsForSearch(options)
  const horizon = options.horizonDays ?? 180
  const end = addDaysIso(options.startDate, horizon)
  const found: CandidateBooking[] = []

  let date = options.startDate
  while (date <= end) {
    if (!isWeekend(date)) {
      const cptTimes = slotsForPsychologist('gulcin', date).filter((time) =>
        isFree(occupancy, 'gulcin', date, time),
      )

      for (const psychologist of psychologists) {
        for (const wiscTime of TEAM_WISC_R_SLOTS) {
          if (!slotsForPsychologist(psychologist, date).includes(wiscTime)) continue
          if (!isFree(occupancy, psychologist, date, wiscTime)) continue

          for (const cptTime of cptTimes) {
            if (!comboPairAllowed(wiscTime, cptTime)) continue
            const times = comboWiscFirst(wiscTime, cptTime) ? [wiscTime, cptTime] : [cptTime, wiscTime]
            if (!facultyAllows(date, [wiscTime, cptTime], options.doctorRule)) continue
            const gapMinutes = comboGapMinutes(wiscTime, cptTime)
            if (gapMinutes === null) continue

            found.push({
              psychologist,
              date,
              times,
              testType: COMBO_TEST_TYPE,
              combo: {
                wiscPsychologist: psychologist,
                wiscTime,
                cptTime,
                gapMinutes,
                wiscFirst: comboWiscFirst(wiscTime, cptTime),
              },
            })
          }
        }
      }
    }
    date = addDaysIso(date, 1)
  }

  return found
}

export function findCandidates(
  slots: SlotRecord[],
  options: SearchOptions,
): CandidateBooking[] {
  if (options.testType === COMBO_TEST_TYPE) {
    return findWiscRCptCandidates(slots, options)
  }

  const occupancy = buildOccupancy(slots)
  const psychologists = psychologistsForSearch(options)
  const horizon = options.horizonDays ?? 180
  const end = addDaysIso(options.startDate, horizon)
  const found: CandidateBooking[] = []

  let date = options.startDate
  while (date <= end) {
    if (!isWeekend(date)) {
      for (const psychologist of psychologists) {
        for (const time of slotsForPsychologist(psychologist, date)) {
          const times = bookingTimes(psychologist, date, time, options.testType)
          if (!times) continue
          if (!facultyAllows(date, times, options.doctorRule)) continue
          if (!times.every((slotTime) => isFree(occupancy, psychologist, date, slotTime))) continue
          found.push({
            psychologist,
            date,
            times,
            testType: options.testType,
          })
        }
      }
    }
    date = addDaysIso(date, 1)
  }

  return found
}

function comboStartMinutes(item: CandidateBooking): number {
  if (!item.combo) return timeToMinutes(item.times[0] ?? '00:00')
  return Math.min(timeToMinutes(item.combo.wiscTime), timeToMinutes(item.combo.cptTime))
}

function compareComboCandidates(
  a: CandidateBooking,
  b: CandidateBooking,
  loads: Record<PsychologistId, number>,
  filterAll: boolean,
): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1

  const gapA = a.combo?.gapMinutes ?? Number.POSITIVE_INFINITY
  const gapB = b.combo?.gapMinutes ?? Number.POSITIVE_INFINITY
  if (gapA !== gapB) return gapA - gapB

  if (gapA === 0 && a.combo && b.combo && a.combo.wiscFirst !== b.combo.wiscFirst) {
    return a.combo.wiscFirst ? -1 : 1
  }

  if (filterAll && loads[a.psychologist] !== loads[b.psychologist]) {
    return loads[a.psychologist] - loads[b.psychologist]
  }

  const startA = comboStartMinutes(a)
  const startB = comboStartMinutes(b)
  if (startA !== startB) return startA - startB
  return a.psychologist.localeCompare(b.psychologist)
}

function compareCandidates(
  a: CandidateBooking,
  b: CandidateBooking,
  loads: Record<PsychologistId, number>,
  testType: TestType,
  filterAll: boolean,
): number {
  if (testType === COMBO_TEST_TYPE) {
    return compareComboCandidates(a, b, loads, filterAll)
  }

  if (a.date !== b.date) return a.date < b.date ? -1 : 1

  if (filterAll) {
    const pool = fairnessPoolFor(testType)
    const aPool = pool.includes(a.psychologist)
    const bPool = pool.includes(b.psychologist)
    if (aPool !== bPool) return aPool ? -1 : 1
    if (aPool && bPool && loads[a.psychologist] !== loads[b.psychologist]) {
      return loads[a.psychologist] - loads[b.psychologist]
    }
  }

  if (a.times[0] !== b.times[0]) return a.times[0] < b.times[0] ? -1 : 1
  return a.psychologist.localeCompare(b.psychologist)
}

export function formatComboLabel(item: CandidateBooking): string {
  if (!item.combo) return item.times.join(' + ')
  const wisc = `${item.combo.wiscTime} WISC-R (${PSYCHOLOGIST_LABELS[item.combo.wiscPsychologist]})`
  const cpt = `${item.combo.cptTime} CPT (${PSYCHOLOGIST_LABELS.gulcin})`
  return item.combo.wiscFirst ? `${wisc} → ${cpt}` : `${cpt} → ${wisc}`
}

function rationaleFor(
  best: CandidateBooking,
  ranked: CandidateBooking[],
  loads: Record<PsychologistId, number>,
  testType: TestType,
  filterAll: boolean,
): string {
  const name = PSYCHOLOGIST_SHORT[best.psychologist]
  const dateLabel = formatTurkishDate(best.date)
  const timeLabel = best.times.join(' + ')

  if (testType === COMBO_TEST_TYPE && best.combo) {
    const comboLabel = formatComboLabel(best)
    const gapLabel = comboGapBadge(best.combo.gapMinutes)
    if (!filterAll) {
      return `${dateLabel} için ${comboLabel} seçilen başlangıç tarihinden itibaren en uygun eşleşmedir (${gapLabel}).`
    }
    return `${name} WISC-R ve Gülçin CPT aynı gün planlanır: ${comboLabel}. ${gapLabel}. Yük: ${loads[best.psychologist]} aktif test.`
  }

  if (testType === 'CPT') {
    return `${name} CPT için tek uygun psikologdur; ${dateLabel} ${timeLabel} en erken boş slottur.`
  }

  if (!filterAll) {
    return `${name} için ${dateLabel} ${timeLabel} seçilen başlangıç tarihinden itibaren en erken uygun slottur.`
  }

  const pool = fairnessPoolFor(testType)
  if (!pool.includes(best.psychologist)) {
    return `${name} bu test için uygun görünmektedir; ${dateLabel} ${timeLabel} en erken boş slottur.`
  }

  const sameDayPool = ranked.filter(
    (item) => item.date === best.date && pool.includes(item.psychologist),
  )
  const uniquePeople = [...new Set(sameDayPool.map((item) => item.psychologist))]
  if (uniquePeople.length > 1) {
    const load = loads[best.psychologist]
    return `${name}, ${dateLabel} günü uygun olan ekip üyeleri arasında en düşük yüke sahiptir (${load} aktif test) ve ${timeLabel} slotu boştur.`
  }

  const laterLower = ranked.find(
    (item) =>
      pool.includes(item.psychologist) &&
      item.date > best.date &&
      loads[item.psychologist] < loads[best.psychologist],
  )
  if (laterLower) {
    return `${name} ${dateLabel} ${timeLabel} ile en erken uygun tarihi sunar; yük dengesi aynı gün alternatif yoksa erken tarihe göre korunur.`
  }

  return `${name}, ${dateLabel} ${timeLabel} ile hem en erken uygun tarihi hem de ekip içi yük dengesini karşılar (${loads[best.psychologist]} aktif test).`
}

export function rankBookings(
  slots: SlotRecord[],
  options: SearchOptions,
  limit = 11,
): RankedBooking[] {
  const loads = loadByPsychologist(slots, options.today)
  const filterAll = options.psychologistFilter === 'all'
  const candidates = findCandidates(slots, options)
  const sorted = [...candidates].sort((a, b) =>
    compareCandidates(a, b, loads, options.testType, filterAll),
  )

  const unique: CandidateBooking[] = []
  const seen = new Set<string>()
  for (const item of sorted) {
    const key = item.combo
      ? `${item.combo.wiscPsychologist}|${item.date}|${item.combo.wiscTime}|${item.combo.cptTime}`
      : `${item.psychologist}|${item.date}|${item.times.join(',')}`
    if (seen.has(key)) continue
    seen.add(key)
    unique.push(item)
  }

  return unique.slice(0, limit).map((item, index) => ({
    ...item,
    load: loads[item.psychologist],
    rationale:
      index === 0
        ? rationaleFor(item, unique, loads, options.testType, filterAll)
        : '',
  }))
}

export function facultyWiscIvBlocked(testType: TestType, doctorRule: DoctorRule): boolean {
  return testType === 'WISC-IV' && doctorRule === 'omer_necati'
}
