import { addDaysIso, formatTurkishDate, isWeekend } from './dates'
import { loadByPsychologist } from './fairness'
import {
  bookingTimes,
  buildOccupancy,
  eligiblePsychologists,
  facultyAllows,
  fairnessPoolFor,
  isFree,
  slotsForPsychologist,
} from './schedule'
import type {
  CandidateBooking,
  PsychologistId,
  RankedBooking,
  SearchOptions,
  SlotRecord,
  TestType,
} from './types'
import { PSYCHOLOGIST_SHORT } from './types'

function psychologistsForSearch(options: SearchOptions): PsychologistId[] {
  const eligible = eligiblePsychologists(options.testType)
  if (options.psychologistFilter === 'all') return eligible
  return eligible.includes(options.psychologistFilter) ? [options.psychologistFilter] : []
}

export function findCandidates(
  slots: SlotRecord[],
  options: SearchOptions,
): CandidateBooking[] {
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
          if (!facultyAllows(date, times, options.facultyPatient)) continue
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

function compareCandidates(
  a: CandidateBooking,
  b: CandidateBooking,
  loads: Record<PsychologistId, number>,
  testType: TestType,
  filterAll: boolean,
): number {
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
    const key = `${item.psychologist}|${item.date}|${item.times.join(',')}`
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

export function facultyWiscIvBlocked(testType: TestType, facultyPatient: boolean): boolean {
  return facultyPatient && testType === 'WISC-IV'
}
