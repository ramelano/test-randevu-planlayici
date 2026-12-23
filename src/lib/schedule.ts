import {
  isFriday,
  isTuesday,
  isWednesday,
  isWeekend,
} from './dates'
import type { PsychologistId, SlotRecord, TestType } from './types'
import { FAIRNESS_POOL } from './types'

export const GULCIN_MORNING = ['08:30', '09:00', '09:30', '10:00', '10:30', '11:00']
export const GULCIN_AFTERNOON = ['13:15', '13:45', '14:15', '14:45', '15:15', '15:45']

export const TEAM_SLOTS = [
  '08:30',
  '09:30',
  '10:00',
  '11:00',
  '13:15',
  '14:15',
  '15:15',
  '15:45',
] as const

export const TEAM_SLOT_DEFAULT: Record<string, TestType | 'WISC-R'> = {
  '08:30': 'WISC-R',
  '09:30': 'AGTE',
  '10:00': 'WISC-R',
  '11:00': 'AGTE',
  '13:15': 'WISC-R',
  '14:15': 'WISC-R',
  '15:15': 'AGTE',
  '15:45': 'AGTE',
}

const TEAM_WISC_SLOTS = ['08:30', '10:00', '13:15', '14:15']
const TEAM_AGTE_SLOTS = ['09:30', '11:00', '15:15', '15:45']

export function isAfternoon(time: string): boolean {
  return time >= '13:00'
}

export function isMorning(time: string): boolean {
  return time < '13:00'
}

export function slotsForPsychologist(psychologist: PsychologistId, date: string): string[] {
  if (isWeekend(date)) return []
  if (psychologist === 'gulcin') {
    if (isWednesday(date)) return []
    if (isTuesday(date)) return [...GULCIN_AFTERNOON]
    return [...GULCIN_MORNING, ...GULCIN_AFTERNOON]
  }
  return [...TEAM_SLOTS]
}

export function halfDaySlots(
  psychologist: PsychologistId,
  date: string,
  half: 'morning' | 'afternoon',
): string[] {
  return slotsForPsychologist(psychologist, date).filter((time) =>
    half === 'morning' ? isMorning(time) : isAfternoon(time),
  )
}

export function eligiblePsychologists(testType: TestType): PsychologistId[] {
  switch (testType) {
    case 'CPT':
      return ['gulcin']
    case 'Stanford-Binet':
      return ['meryem', 'evrim', 'gulcin']
    case 'WISC-IV':
      return ['meryem', 'kubra']
    case 'WISC-R':
    case 'AGTE':
      return ['meryem', 'kubra', 'evrim', 'gulcin']
  }
}

export function fairnessPoolFor(testType: TestType): PsychologistId[] {
  return eligiblePsychologists(testType).filter((id) => FAIRNESS_POOL.includes(id))
}

export function slotCompatible(
  psychologist: PsychologistId,
  date: string,
  time: string,
  testType: TestType,
): boolean {
  const daySlots = slotsForPsychologist(psychologist, date)
  if (!daySlots.includes(time)) return false
  if (!eligiblePsychologists(testType).includes(psychologist)) return false

  if (psychologist === 'gulcin') {
    if (testType === 'WISC-IV') return false
    if (testType === 'AGTE' || testType === 'CPT') return true
    if (testType === 'WISC-R' || testType === 'Stanford-Binet') {
      return consecutivePair(psychologist, date, time) !== null
    }
    return false
  }

  if (testType === 'AGTE') return TEAM_AGTE_SLOTS.includes(time)
  if (testType === 'CPT') return false
  if (testType === 'WISC-IV') return time === '13:15'
  if (testType === 'Stanford-Binet') {
    return psychologist !== 'kubra' && TEAM_WISC_SLOTS.includes(time)
  }
  if (testType === 'WISC-R') return TEAM_WISC_SLOTS.includes(time)
  return false
}

export function consecutivePair(
  psychologist: PsychologistId,
  date: string,
  startTime: string,
): [string, string] | null {
  if (psychologist === 'gulcin') {
    const morning = GULCIN_MORNING.filter((time) => slotsForPsychologist(psychologist, date).includes(time))
    const afternoon = GULCIN_AFTERNOON.filter((time) =>
      slotsForPsychologist(psychologist, date).includes(time),
    )
    for (const half of [morning, afternoon]) {
      const index = half.indexOf(startTime)
      if (index >= 0 && index < half.length - 1) {
        return [half[index], half[index + 1]]
      }
    }
    return null
  }

  if (startTime === '13:15' && slotsForPsychologist(psychologist, date).includes('14:15')) {
    return ['13:15', '14:15']
  }
  return null
}

export function bookingTimes(
  psychologist: PsychologistId,
  date: string,
  startTime: string,
  testType: TestType,
): string[] | null {
  if (!slotCompatible(psychologist, date, startTime, testType)) return null
  if (psychologist === 'gulcin' && (testType === 'WISC-R' || testType === 'Stanford-Binet')) {
    const pair = consecutivePair(psychologist, date, startTime)
    return pair ? [...pair] : null
  }
  if (testType === 'WISC-IV') {
    return ['13:15', '14:15']
  }
  return [startTime]
}

export function occupancyKey(psychologist: PsychologistId, date: string, time: string): string {
  return `${psychologist}|${date}|${time}`
}

export function buildOccupancy(slots: SlotRecord[]): Map<string, SlotRecord> {
  const map = new Map<string, SlotRecord>()
  for (const slot of slots) {
    map.set(occupancyKey(slot.psychologist, slot.slot_date, slot.slot_time), slot)
  }
  return map
}

export function isFree(
  occupancy: Map<string, SlotRecord>,
  psychologist: PsychologistId,
  date: string,
  time: string,
): boolean {
  return !occupancy.has(occupancyKey(psychologist, date, time))
}

export function facultyAllows(date: string, times: string[], facultyPatient: boolean): boolean {
  if (!facultyPatient) return true
  if (isFriday(date)) return false
  return times.every((time) => !isAfternoon(time))
}

export function defaultTestForSlot(psychologist: PsychologistId, time: string): TestType | 'OTHER' {
  if (psychologist === 'gulcin') return 'OTHER'
  const mapped = TEAM_SLOT_DEFAULT[time]
  if (!mapped) return 'OTHER'
  if (mapped === 'WISC-R') return 'WISC-R'
  return mapped
}

export function compatibleTestsForSlot(
  psychologist: PsychologistId,
  date: string,
  time: string,
): TestType[] {
  const tests: TestType[] = ['WISC-R', 'Stanford-Binet', 'AGTE', 'CPT', 'WISC-IV']
  return tests.filter((test) => slotCompatible(psychologist, date, time, test))
}
