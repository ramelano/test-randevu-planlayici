import {
  isFriday,
  isTuesday,
  isWednesday,
  isWeekend,
} from './dates'
import type { DoctorRule, PsychologistId, SlotRecord, SlotTestType, TestType } from './types'
import { FAIRNESS_POOL, SLOT_TEST_TYPES, TEAM_WISC_R_SLOTS, WISC_R_CPT_POOL } from './types'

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

export const TEAM_SLOT_DEFAULT: Record<string, SlotTestType | 'WISC-R'> = {
  '08:30': 'WISC-R',
  '09:30': 'AGTE',
  '10:00': 'WISC-R',
  '11:00': 'AGTE',
  '13:15': 'WISC-R',
  '14:15': 'WISC-R',
  '15:15': 'AGTE',
  '15:45': 'AGTE',
}

const TEAM_WISC_SLOTS: string[] = [...TEAM_WISC_R_SLOTS]
const TEAM_AGTE_SLOTS: string[] = ['09:30', '11:00', '15:15', '15:45']
const WISC_R_DURATION = 60
const CPT_DURATION = 30
const MAX_COMBO_GAP_MINUTES = 60

export const GULCIN_SECONDARY_MAX_CPT = 1
export const GULCIN_SECONDARY_MAX_BOOKED_SLOTS = 3
export const SECONDARY_PRIORITY_BADGE = 'İkincil öncelik · CPT yoğunluğu düşük'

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
    case 'WISC-R + CPT':
      return [...WISC_R_CPT_POOL]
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
  if (testType === 'WISC-R + CPT') return false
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

export function facultyAllows(date: string, times: string[], doctorRule: DoctorRule): boolean {
  if (doctorRule === 'assistant') return true
  if (isFriday(date)) return false
  if (doctorRule === 'fatma_hursit') return true
  return times.every((time) => !isAfternoon(time))
}

export function defaultTestForSlot(
  psychologist: PsychologistId,
  time: string,
): SlotTestType | 'OTHER' {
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
): SlotTestType[] {
  const tests: SlotTestType[] = [...SLOT_TEST_TYPES]
  return tests.filter((test) => slotCompatible(psychologist, date, time, test))
}

export type EligibleSlotTest = {
  testType: SlotTestType
  slotCount: number
  times: string[]
}

export function eligibleTestsForSlot(
  occupancy: Map<string, SlotRecord>,
  psychologist: PsychologistId,
  date: string,
  time: string,
): EligibleSlotTest[] {
  if (!slotsForPsychologist(psychologist, date).includes(time)) return []
  if (!isFree(occupancy, psychologist, date, time)) return []

  const eligible: EligibleSlotTest[] = []
  for (const testType of SLOT_TEST_TYPES) {
    const times = bookingTimes(psychologist, date, time, testType)
    if (!times) continue
    if (!times.every((slotTime) => isFree(occupancy, psychologist, date, slotTime))) continue
    eligible.push({
      testType,
      slotCount: times.length,
      times,
    })
  }
  return eligible
}

export function eligibleTestLabel(test: EligibleSlotTest): string {
  return test.slotCount > 1 ? `${test.testType} (${test.slotCount} slot)` : test.testType
}

export function eligibleTestsSummary(time: string, tests: EligibleSlotTest[]): string {
  if (tests.length === 0) return `${time} Boş. Verilebilecek test yok.`
  return `${time} Boş. Verilebilecek testler: ${tests.map(eligibleTestLabel).join(', ')}`
}

export function timeToMinutes(time: string): number {
  const [hour, minute] = time.split(':').map(Number)
  return (hour ?? 0) * 60 + (minute ?? 0)
}

export function intervalsOverlap(
  startA: string,
  durationA: number,
  startB: string,
  durationB: number,
): boolean {
  const a0 = timeToMinutes(startA)
  const b0 = timeToMinutes(startB)
  return a0 < b0 + durationB && b0 < a0 + durationA
}

export function comboGapMinutes(wiscTime: string, cptTime: string): number | null {
  if (intervalsOverlap(wiscTime, WISC_R_DURATION, cptTime, CPT_DURATION)) return null
  const wiscStart = timeToMinutes(wiscTime)
  const cptStart = timeToMinutes(cptTime)
  if (cptStart >= wiscStart + WISC_R_DURATION) {
    return cptStart - (wiscStart + WISC_R_DURATION)
  }
  if (wiscStart >= cptStart + CPT_DURATION) {
    return wiscStart - (cptStart + CPT_DURATION)
  }
  return null
}

export function isSameHalfDay(timeA: string, timeB: string): boolean {
  return isMorning(timeA) === isMorning(timeB)
}

export function comboWiscFirst(wiscTime: string, cptTime: string): boolean {
  return timeToMinutes(wiscTime) < timeToMinutes(cptTime)
}

export function comboPairAllowed(wiscTime: string, cptTime: string): boolean {
  if (!comboWiscFirst(wiscTime, cptTime)) return false
  if (!isSameHalfDay(wiscTime, cptTime)) return false
  const gap = comboGapMinutes(wiscTime, cptTime)
  return gap !== null && gap <= MAX_COMBO_GAP_MINUTES
}

export function isSecondaryPriorityTest(testType: TestType): boolean {
  return testType === 'WISC-R' || testType === 'Stanford-Binet' || testType === 'WISC-R + CPT'
}

export function gulcinDayLoad(
  slots: SlotRecord[],
  date: string,
): { cptCount: number; bookedCount: number } {
  let cptCount = 0
  let bookedCount = 0
  for (const slot of slots) {
    if (slot.psychologist !== 'gulcin' || slot.slot_date !== date || slot.status !== 'booked') continue
    bookedCount += 1
    if (slot.test_type === 'CPT') cptCount += 1
  }
  return { cptCount, bookedCount }
}

export function gulcinEligibleForSecondaryTests(slots: SlotRecord[], date: string): boolean {
  const { cptCount, bookedCount } = gulcinDayLoad(slots, date)
  return cptCount <= GULCIN_SECONDARY_MAX_CPT && bookedCount <= GULCIN_SECONDARY_MAX_BOOKED_SLOTS
}

export function comboWiscTimes(
  wiscPsychologist: PsychologistId,
  date: string,
  wiscTime: string,
): string[] {
  if (wiscPsychologist === 'gulcin') {
    const pair = consecutivePair('gulcin', date, wiscTime)
    return pair ? [...pair] : []
  }
  return [wiscTime]
}

export function gulcinSelfComboOptions(
  date: string,
): Array<{ wiscTime: string; wiscTimes: string[]; cptTime: string; times: string[] }> {
  const options: Array<{ wiscTime: string; wiscTimes: string[]; cptTime: string; times: string[] }> = []
  for (const half of ['morning', 'afternoon'] as const) {
    const slots = halfDaySlots('gulcin', date, half)
    for (let index = 0; index <= slots.length - 3; index += 1) {
      const wiscTimes = [slots[index]!, slots[index + 1]!]
      const cptTime = slots[index + 2]!
      options.push({
        wiscTime: wiscTimes[0]!,
        wiscTimes,
        cptTime,
        times: [...wiscTimes, cptTime],
      })
    }
  }
  return options
}

export function comboGapBadge(gapMinutes: number): string {
  if (gapMinutes === 0) return 'Peş peşe (0 dk ara)'
  return `${gapMinutes} dk ara`
}

export function comboBookingRows(params: {
  wiscPsychologist: PsychologistId
  date: string
  wiscTime: string
  cptTime: string
  groupId: string
  note?: string | null
}): Array<{
  psychologist: PsychologistId
  slot_date: string
  slot_time: string
  status: 'booked'
  test_type: 'WISC-R' | 'CPT'
  group_id: string
  block_reason: null
  note: string | null
  source: 'manual'
  updated_at: string
}> {
  const updatedAt = new Date().toISOString()
  const note = params.note ?? null
  const wiscTimes = comboWiscTimes(params.wiscPsychologist, params.date, params.wiscTime)
  return [
    ...wiscTimes.map((slotTime) => ({
      psychologist: params.wiscPsychologist,
      slot_date: params.date,
      slot_time: slotTime,
      status: 'booked' as const,
      test_type: 'WISC-R' as const,
      group_id: params.groupId,
      block_reason: null,
      note,
      source: 'manual' as const,
      updated_at: updatedAt,
    })),
    {
      psychologist: 'gulcin',
      slot_date: params.date,
      slot_time: params.cptTime,
      status: 'booked',
      test_type: 'CPT',
      group_id: params.groupId,
      block_reason: null,
      note,
      source: 'manual',
      updated_at: updatedAt,
    },
  ]
}

export function pairedGroupSlots(slots: SlotRecord[], slot: SlotRecord): SlotRecord[] {
  if (!slot.group_id) return [slot]
  const pair = slots.filter((item) => item.group_id === slot.group_id)
  return pair.length > 0 ? pair : [slot]
}
