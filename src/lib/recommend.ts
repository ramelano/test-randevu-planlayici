import { addDaysIso, formatTurkishDate, isWeekend } from './dates'
import { loadByPsychologist } from './fairness'
import {
  bookingTimes,
  buildOccupancy,
  comboGapBadge,
  comboGapMinutes,
  comboPairAllowed,
  comboWiscFirst,
  comboWiscTimes,
  eligiblePsychologists,
  facultyAllows,
  fairnessPoolFor,
  gulcinEligibleForSecondaryTests,
  gulcinSelfComboOptions,
  isFree,
  isSecondaryPriorityTest,
  SECONDARY_PRIORITY_BADGE,
  slotsForPsychologist,
  timeToMinutes,
} from './schedule'
import type {
  CandidateBooking,
  DoctorRule,
  PsychologistId,
  RankedBooking,
  RecommendationDayGroup,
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

export const RECOMMENDATION_DAY_LIMIT = 5
export const RECOMMENDATION_PER_DAY_LIMIT = 8
export const RECOMMENDATION_SECONDARY_PER_DAY = 3

function psychologistsForSearch(options: SearchOptions): PsychologistId[] {
  if (options.testType === COMBO_TEST_TYPE) {
    if (options.psychologistFilter === 'all') return [...WISC_R_CPT_POOL, 'gulcin']
    if (options.psychologistFilter === 'gulcin') return ['gulcin']
    return WISC_R_CPT_POOL.includes(options.psychologistFilter) ? [options.psychologistFilter] : []
  }

  const eligible = eligiblePsychologists(options.testType)
  if (options.psychologistFilter === 'all') return eligible
  return eligible.includes(options.psychologistFilter) ? [options.psychologistFilter] : []
}

function comboFacultyTimes(item: {
  wiscPsychologist: PsychologistId
  date: string
  wiscTime: string
  cptTime: string
}): string[] {
  return [...comboWiscTimes(item.wiscPsychologist, item.date, item.wiscTime), item.cptTime]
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
        if (psychologist === 'gulcin') {
          if (!gulcinEligibleForSecondaryTests(slots, date)) continue
          for (const option of gulcinSelfComboOptions(date)) {
            if (!option.times.every((slotTime) => isFree(occupancy, 'gulcin', date, slotTime))) continue
            if (!facultyAllows(date, option.times, options.doctorRule)) continue
            if (!comboPairAllowed(option.wiscTime, option.cptTime)) continue
            const gapMinutes = comboGapMinutes(option.wiscTime, option.cptTime)
            if (gapMinutes === null) continue
            found.push({
              psychologist: 'gulcin',
              date,
              times: option.times,
              testType: COMBO_TEST_TYPE,
              combo: {
                wiscPsychologist: 'gulcin',
                wiscTime: option.wiscTime,
                cptTime: option.cptTime,
                gapMinutes,
                wiscFirst: true,
              },
            })
          }
          continue
        }

        for (const wiscTime of TEAM_WISC_R_SLOTS) {
          if (!slotsForPsychologist(psychologist, date).includes(wiscTime)) continue
          if (!isFree(occupancy, psychologist, date, wiscTime)) continue

          for (const cptTime of cptTimes) {
            if (!comboPairAllowed(wiscTime, cptTime)) continue
            if (!comboWiscFirst(wiscTime, cptTime)) continue
            const facultyTimes = comboFacultyTimes({
              wiscPsychologist: psychologist,
              date,
              wiscTime,
              cptTime,
            })
            if (!facultyAllows(date, facultyTimes, options.doctorRule)) continue
            const gapMinutes = comboGapMinutes(wiscTime, cptTime)
            if (gapMinutes === null) continue

            found.push({
              psychologist,
              date,
              times: [wiscTime, cptTime],
              testType: COMBO_TEST_TYPE,
              combo: {
                wiscPsychologist: psychologist,
                wiscTime,
                cptTime,
                gapMinutes,
                wiscFirst: true,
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
        if (
          psychologist === 'gulcin' &&
          isSecondaryPriorityTest(options.testType) &&
          !gulcinEligibleForSecondaryTests(slots, date)
        ) {
          continue
        }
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
  return timeToMinutes(item.combo.wiscTime)
}

function isSecondaryCandidate(item: CandidateBooking, testType: TestType): boolean {
  return item.psychologist === 'gulcin' && isSecondaryPriorityTest(testType)
}

function compareComboCandidates(
  a: CandidateBooking,
  b: CandidateBooking,
  loads: Record<PsychologistId, number>,
  filterAll: boolean,
): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1

  if (filterAll) {
    const aSecondary = a.psychologist === 'gulcin'
    const bSecondary = b.psychologist === 'gulcin'
    if (aSecondary !== bSecondary) return aSecondary ? 1 : -1
  }

  const gapA = a.combo?.gapMinutes ?? Number.POSITIVE_INFINITY
  const gapB = b.combo?.gapMinutes ?? Number.POSITIVE_INFINITY
  if (gapA !== gapB) return gapA - gapB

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
  return `${wisc} → ${cpt}`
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
    if (best.psychologist === 'gulcin') {
      return `${dateLabel} için ${comboLabel} aynı gün peş peşe planlanır (${gapLabel}). ${SECONDARY_PRIORITY_BADGE}.`
    }
    if (!filterAll) {
      return `${dateLabel} için ${comboLabel} seçilen başlangıç tarihinden itibaren en uygun eşleşmedir (${gapLabel}).`
    }
    return `${name} WISC-R ve CPT aynı gün planlanır: ${comboLabel}. ${gapLabel}. Yük: ${loads[best.psychologist]} aktif test.`
  }

  if (testType === 'CPT') {
    return `${name} CPT için tek uygun psikologdur; ${dateLabel} ${timeLabel} en erken boş slottur.`
  }

  if (best.psychologist === 'gulcin' && isSecondaryPriorityTest(testType)) {
    return `${name} için ${dateLabel} ${timeLabel} ikincil öncelikli seçenektir. ${SECONDARY_PRIORITY_BADGE}.`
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

function uniqueCandidates(sorted: CandidateBooking[]): CandidateBooking[] {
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
  return unique
}

export function selectRecommendationsAcrossDays(
  unique: CandidateBooking[],
  testType: TestType,
  maxDays = RECOMMENDATION_DAY_LIMIT,
  maxPerDay = RECOMMENDATION_PER_DAY_LIMIT,
): CandidateBooking[] {
  const dates: string[] = []
  const byDate = new Map<string, CandidateBooking[]>()
  for (const item of unique) {
    const list = byDate.get(item.date)
    if (!list) {
      dates.push(item.date)
      byDate.set(item.date, [item])
    } else {
      list.push(item)
    }
  }

  const selected: CandidateBooking[] = []
  for (const date of dates.slice(0, maxDays)) {
    const dayItems = byDate.get(date) ?? []
    if (!isSecondaryPriorityTest(testType)) {
      selected.push(...dayItems.slice(0, maxPerDay))
      continue
    }

    const primary = dayItems.filter((item) => !isSecondaryCandidate(item, testType))
    const secondary = dayItems.filter((item) => isSecondaryCandidate(item, testType))
    const secondaryTake = Math.min(secondary.length, RECOMMENDATION_SECONDARY_PER_DAY)
    const primaryTake = Math.max(0, maxPerDay - secondaryTake)
    selected.push(...primary.slice(0, primaryTake), ...secondary.slice(0, secondaryTake))
  }
  return selected
}

export function groupRecommendationsByDate(items: RankedBooking[]): RecommendationDayGroup[] {
  const groups: RecommendationDayGroup[] = []
  for (const item of items) {
    const last = groups[groups.length - 1]
    if (!last || last.date !== item.date) {
      groups.push({ date: item.date, items: [item] })
    } else {
      last.items.push(item)
    }
  }
  return groups
}

export function rankBookings(
  slots: SlotRecord[],
  options: SearchOptions,
): RankedBooking[] {
  const loads = loadByPsychologist(slots, options.today)
  const filterAll = options.psychologistFilter === 'all'
  const candidates = findCandidates(slots, options)
  const sorted = [...candidates].sort((a, b) =>
    compareCandidates(a, b, loads, options.testType, filterAll),
  )
  const unique = uniqueCandidates(sorted)
  const selected = selectRecommendationsAcrossDays(unique, options.testType)

  return selected.map((item, index) => ({
    ...item,
    load: loads[item.psychologist],
    secondaryPriority: isSecondaryCandidate(item, options.testType),
    rationale:
      index === 0
        ? rationaleFor(item, unique, loads, options.testType, filterAll)
        : '',
  }))
}

export function facultyWiscIvBlocked(testType: TestType, doctorRule: DoctorRule): boolean {
  return testType === 'WISC-IV' && doctorRule === 'omer_necati'
}
