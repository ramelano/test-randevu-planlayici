import { isTuesday, isWednesday } from './dates'
import {
  emptyFairnessBreakdown,
  fairnessTestType,
  type FairnessBreakdown,
} from './fairness'
import { occupancyKey, slotsForPsychologist } from './schedule'
import type { PsychologistId, SlotRecord } from './types'

export type CalendarSlotFilter = 'all' | 'free' | 'booked' | 'blocked'

export type CalendarWeekSummary = {
  free: number
  booked: number
  blocked: number
  closedDays: number
  byType: FairnessBreakdown
}

export function slotMatchesFilter(
  record: SlotRecord | undefined,
  filter: CalendarSlotFilter,
): boolean {
  if (filter === 'all') return true
  if (filter === 'free') return !record
  if (filter === 'booked') return record?.status === 'booked'
  return record?.status === 'blocked'
}

export function recurringClosedLabel(
  psychologist: PsychologistId,
  date: string,
): string | null {
  if (slotsForPsychologist(psychologist, date).length > 0) return null
  if (psychologist === 'gulcin' && isWednesday(date)) return 'Çarşamba kapalı'
  return 'Kapalı'
}

export function recurringHalfDayNote(
  psychologist: PsychologistId,
  date: string,
): string | null {
  if (psychologist === 'gulcin' && isTuesday(date) && slotsForPsychologist(psychologist, date).length > 0) {
    return 'Sabah kapalı'
  }
  return null
}

export function summarizeVisibleWeek(
  occupancy: Map<string, SlotRecord>,
  psychologists: readonly PsychologistId[],
  days: readonly string[],
): CalendarWeekSummary {
  const summary: CalendarWeekSummary = {
    free: 0,
    booked: 0,
    blocked: 0,
    closedDays: 0,
    byType: emptyFairnessBreakdown(),
  }
  const seenGroups = new Set<string>()

  for (const psychologist of psychologists) {
    for (const date of days) {
      const daySlots = slotsForPsychologist(psychologist, date)
      if (daySlots.length === 0) {
        summary.closedDays += 1
        continue
      }

      for (const time of daySlots) {
        const record = occupancy.get(occupancyKey(psychologist, date, time))
        if (!record) {
          summary.free += 1
          continue
        }
        if (record.status === 'blocked') {
          summary.blocked += 1
          continue
        }

        summary.booked += 1
        if (record.group_id) {
          const groupKey = `${record.psychologist}|${record.group_id}`
          if (seenGroups.has(groupKey)) continue
          seenGroups.add(groupKey)
        }
        summary.byType[fairnessTestType(record.test_type)] += 1
      }
    }
  }

  return summary
}

export function pairedSlotRole(
  record: SlotRecord | undefined,
  dayRecords: Array<SlotRecord | undefined>,
): 'start' | 'continue' | null {
  if (!record?.group_id || record.status !== 'booked') return null
  const mates = dayRecords.filter(
    (item) => item?.status === 'booked' && item.group_id === record.group_id,
  )
  if (mates.length < 2) return 'start'
  const first = mates[0]
  return first === record || first?.slot_time === record.slot_time ? 'start' : 'continue'
}
