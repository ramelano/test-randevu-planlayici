import { describe, expect, it } from 'vitest'
import {
  countActiveTests,
  loadByPsychologist,
  statsByPsychologist,
  statsForPsychologist,
  sumFairnessBreakdown,
} from '../fairness'
import { rankBookings } from '../recommend'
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

describe('fairness load', () => {
  const today = '2026-12-23'

  it('counts last 30 days plus future booked tests', () => {
    const slots = [
      booked('meryem', '2026-11-22', '08:30'),
      booked('meryem', '2026-11-23', '10:00'),
      booked('meryem', '2027-01-10', '13:15'),
    ]
    expect(countActiveTests(slots, 'meryem', today)).toBe(2)
  })

  it('excludes blocked slots from load', () => {
    const slots: SlotRecord[] = [
      booked('kubra', '2026-12-20', '08:30'),
      {
        psychologist: 'kubra',
        slot_date: '2026-12-21',
        slot_time: '09:30',
        status: 'blocked',
        test_type: null,
        group_id: null,
        block_reason: 'İZİN',
        note: null,
        source: 'pdf',
      },
      {
        psychologist: 'kubra',
        slot_date: '2027-01-12',
        slot_time: '10:00',
        status: 'blocked',
        test_type: null,
        group_id: null,
        block_reason: 'KAPALI',
        note: null,
        source: 'manual',
      },
    ]
    expect(countActiveTests(slots, 'kubra', today)).toBe(1)
  })

  it('counts paired group_id bookings as one test', () => {
    const group = '11111111-1111-1111-1111-111111111111'
    const slots = [
      booked('meryem', '2027-01-15', '13:15', { test_type: 'WISC-IV', group_id: group }),
      booked('meryem', '2027-01-15', '14:15', { test_type: 'WISC-IV', group_id: group }),
      booked('gulcin', '2027-01-15', '08:30', { group_id: '22222222-2222-2222-2222-222222222222' }),
      booked('gulcin', '2027-01-15', '09:00', { group_id: '22222222-2222-2222-2222-222222222222' }),
    ]
    expect(countActiveTests(slots, 'meryem', today)).toBe(1)
    expect(countActiveTests(slots, 'gulcin', today)).toBe(1)
    expect(loadByPsychologist(slots, today).meryem).toBe(1)
  })

  it('counts a cross-psychologist WISC-R + CPT group as one test for each psychologist', () => {
    const group = '33333333-3333-3333-3333-333333333333'
    const slots = [
      booked('meryem', '2027-01-18', '10:00', { test_type: 'WISC-R', group_id: group }),
      booked('gulcin', '2027-01-18', '11:00', { test_type: 'CPT', group_id: group }),
    ]
    expect(countActiveTests(slots, 'meryem', today)).toBe(1)
    expect(countActiveTests(slots, 'gulcin', today)).toBe(1)
    expect(loadByPsychologist(slots, today)).toMatchObject({ meryem: 1, gulcin: 1, kubra: 0, evrim: 0 })
  })

  it('prefers the lower-load psychologist on the same earliest date', () => {
    const slots = [
      booked('meryem', '2026-12-20', '08:30'),
      booked('meryem', '2026-12-21', '10:00'),
      booked('kubra', '2026-12-22', '08:30'),
    ]
    const ranked = rankBookings(slots, {
      testType: 'WISC-R',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'all',
      today,
      horizonDays: 1,
    })
    expect(ranked[0]?.date).toBe('2027-01-04')
    expect(ranked[0]?.psychologist).toBe('evrim')
    expect(ranked[0]?.rationale).toMatch(/yük/i)
  })
})

describe('fairness test-type breakdown', () => {
  const today = '2026-12-23'

  it('returns zeroed buckets and a zero total when there are no booked tests', () => {
    const stats = statsForPsychologist([], 'meryem', today)
    expect(stats.total).toBe(0)
    expect(stats.byType).toEqual({
      'WISC-R': 0,
      'Stanford-Binet': 0,
      AGTE: 0,
      CPT: 0,
      'WISC-IV': 0,
      OTHER: 0,
    })
    expect(sumFairnessBreakdown(stats.byType)).toBe(stats.total)
    expect(statsByPsychologist([], today).kubra.total).toBe(0)
  })

  it('counts each stored test type, including OTHER and missing types', () => {
    const slots = [
      booked('meryem', '2027-01-10', '08:30', { test_type: 'WISC-R' }),
      booked('meryem', '2027-01-10', '09:30', { test_type: 'AGTE' }),
      booked('meryem', '2027-01-11', '10:00', { test_type: 'Stanford-Binet' }),
      booked('meryem', '2027-01-11', '13:15', { test_type: 'WISC-IV' }),
      booked('gulcin', '2027-01-12', '08:30', { test_type: 'CPT' }),
      booked('gulcin', '2027-01-12', '09:00', { test_type: 'OTHER' }),
      booked('gulcin', '2027-01-12', '09:30', { test_type: null }),
    ]
    const meryem = statsForPsychologist(slots, 'meryem', today)
    const gulcin = statsForPsychologist(slots, 'gulcin', today)

    expect(meryem.byType).toMatchObject({
      'WISC-R': 1,
      AGTE: 1,
      'Stanford-Binet': 1,
      'WISC-IV': 1,
      CPT: 0,
      OTHER: 0,
    })
    expect(gulcin.byType).toMatchObject({ CPT: 1, OTHER: 2 })
    expect(meryem.total).toBe(4)
    expect(gulcin.total).toBe(3)
    expect(sumFairnessBreakdown(meryem.byType)).toBe(meryem.total)
    expect(sumFairnessBreakdown(gulcin.byType)).toBe(gulcin.total)
    expect(countActiveTests(slots, 'meryem', today)).toBe(meryem.total)
    expect(loadByPsychologist(slots, today)).toMatchObject({ meryem: 4, gulcin: 3, kubra: 0, evrim: 0 })
  })

  it('counts a 2-slot group_id pair as one test in its type bucket', () => {
    const wiscIv = '11111111-1111-1111-1111-111111111111'
    const stanford = '22222222-2222-2222-2222-222222222222'
    const other = '44444444-4444-4444-4444-444444444444'
    const slots = [
      booked('meryem', '2027-01-15', '13:15', { test_type: 'WISC-IV', group_id: wiscIv }),
      booked('meryem', '2027-01-15', '14:15', { test_type: 'WISC-IV', group_id: wiscIv }),
      booked('gulcin', '2027-01-15', '08:30', { test_type: 'Stanford-Binet', group_id: stanford }),
      booked('gulcin', '2027-01-15', '09:00', { test_type: 'Stanford-Binet', group_id: stanford }),
      booked('evrim', '2027-01-16', '08:30', { test_type: 'OTHER', group_id: other }),
      booked('evrim', '2027-01-16', '10:00', { test_type: 'OTHER', group_id: other }),
      booked('meryem', '2027-01-17', '09:30', { test_type: 'AGTE' }),
    ]

    const meryem = statsForPsychologist(slots, 'meryem', today)
    const gulcin = statsForPsychologist(slots, 'gulcin', today)
    const evrim = statsForPsychologist(slots, 'evrim', today)

    expect(meryem.byType['WISC-IV']).toBe(1)
    expect(meryem.byType.AGTE).toBe(1)
    expect(meryem.total).toBe(2)
    expect(gulcin.byType['Stanford-Binet']).toBe(1)
    expect(gulcin.total).toBe(1)
    expect(evrim.byType.OTHER).toBe(1)
    expect(evrim.total).toBe(1)
    expect(sumFairnessBreakdown(meryem.byType)).toBe(meryem.total)
    expect(sumFairnessBreakdown(gulcin.byType)).toBe(gulcin.total)
    expect(sumFairnessBreakdown(evrim.byType)).toBe(evrim.total)
  })

  it('keeps the breakdown sum equal to the total across mixed slots', () => {
    const group = '33333333-3333-3333-3333-333333333333'
    const slots: SlotRecord[] = [
      booked('meryem', '2026-11-22', '08:30', { test_type: 'WISC-R' }),
      booked('meryem', '2026-11-23', '10:00', { test_type: 'WISC-R' }),
      booked('meryem', '2027-01-18', '10:00', { test_type: 'WISC-R', group_id: group }),
      booked('gulcin', '2027-01-18', '11:00', { test_type: 'CPT', group_id: group }),
      booked('kubra', '2027-01-19', '09:30', { test_type: 'AGTE' }),
      booked('kubra', '2027-01-19', '11:00', { test_type: 'OTHER' }),
      {
        psychologist: 'kubra',
        slot_date: '2027-01-20',
        slot_time: '10:00',
        status: 'blocked',
        test_type: null,
        group_id: null,
        block_reason: 'İZİN',
        note: null,
        source: 'pdf',
      },
    ]

    const all = statsByPsychologist(slots, today)
    for (const id of ['meryem', 'kubra', 'evrim', 'gulcin'] as const) {
      expect(sumFairnessBreakdown(all[id].byType)).toBe(all[id].total)
      expect(all[id].total).toBe(countActiveTests(slots, id, today))
    }
    expect(all.meryem.byType['WISC-R']).toBe(2)
    expect(all.gulcin.byType.CPT).toBe(1)
    expect(all.kubra.byType).toMatchObject({ AGTE: 1, OTHER: 1 })
    expect(all.evrim.total).toBe(0)
  })
})
