import { describe, expect, it } from 'vitest'
import {
  pairedSlotRole,
  recurringClosedLabel,
  recurringHalfDayNote,
  slotMatchesFilter,
  summarizeVisibleWeek,
} from '../calendarView'
import { formatTurkishWeekRange } from '../dates'
import { buildOccupancy } from '../schedule'
import type { SlotRecord } from '../types'

function booked(
  psychologist: SlotRecord['psychologist'],
  date: string,
  time: string,
  extra: Partial<SlotRecord> = {},
): SlotRecord {
  return {
    psychologist,
    slot_date: date,
    slot_time: time,
    status: 'booked',
    test_type: 'WISC-R',
    group_id: null,
    block_reason: null,
    note: null,
    source: 'manual',
    ...extra,
  }
}

describe('calendar view helpers', () => {
  it('formats a readable Turkish week range', () => {
    expect(formatTurkishWeekRange('2026-12-21')).toBe('21–25 Aralık 2026')
    expect(formatTurkishWeekRange('2026-12-28')).toBe('28 Aralık 2026 – 1 Ocak 2027')
  })

  it('filters free, booked, and blocked slots', () => {
    const bookedSlot = booked('meryem', '2026-12-21', '08:30')
    const blockedSlot: SlotRecord = {
      ...bookedSlot,
      status: 'blocked',
      test_type: null,
      block_reason: 'İZİN',
    }
    expect(slotMatchesFilter(undefined, 'free')).toBe(true)
    expect(slotMatchesFilter(bookedSlot, 'free')).toBe(false)
    expect(slotMatchesFilter(bookedSlot, 'booked')).toBe(true)
    expect(slotMatchesFilter(blockedSlot, 'blocked')).toBe(true)
    expect(slotMatchesFilter(undefined, 'all')).toBe(true)
  })

  it('labels recurring closed periods', () => {
    expect(recurringClosedLabel('gulcin', '2026-12-23')).toBe('Çarşamba kapalı')
    expect(recurringClosedLabel('meryem', '2026-12-23')).toBeNull()
    expect(recurringHalfDayNote('gulcin', '2026-12-22')).toBe('Sabah kapalı')
    expect(recurringHalfDayNote('gulcin', '2026-12-21')).toBeNull()
  })

  it('summarizes the visible week and counts paired tests once', () => {
    const group = '11111111-1111-1111-1111-111111111111'
    const slots = [
      booked('meryem', '2026-12-21', '13:15', { test_type: 'WISC-IV', group_id: group }),
      booked('meryem', '2026-12-21', '14:15', { test_type: 'WISC-IV', group_id: group }),
      booked('meryem', '2026-12-22', '09:30', { test_type: 'AGTE' }),
      {
        psychologist: 'meryem' as const,
        slot_date: '2026-12-22',
        slot_time: '10:00',
        status: 'blocked' as const,
        test_type: null,
        group_id: null,
        block_reason: 'İZİN',
        note: null,
        source: 'manual' as const,
      },
    ]
    const occupancy = buildOccupancy(slots)
    const summary = summarizeVisibleWeek(occupancy, ['meryem'], [
      '2026-12-21',
      '2026-12-22',
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
    ])

    expect(summary.booked).toBe(3)
    expect(summary.blocked).toBe(1)
    expect(summary.byType['WISC-IV']).toBe(1)
    expect(summary.byType.AGTE).toBe(1)
    expect(summary.free).toBeGreaterThan(0)
    expect(summary.closedDays).toBe(0)
  })

  it('marks paired booked slots as a linked start and continuation', () => {
    const group = '22222222-2222-2222-2222-222222222222'
    const first = booked('meryem', '2026-12-21', '13:15', { test_type: 'WISC-IV', group_id: group })
    const second = booked('meryem', '2026-12-21', '14:15', { test_type: 'WISC-IV', group_id: group })
    expect(pairedSlotRole(first, [first, second])).toBe('start')
    expect(pairedSlotRole(second, [first, second])).toBe('continue')
    expect(pairedSlotRole(booked('meryem', '2026-12-21', '08:30'), [undefined])).toBeNull()
  })
})
