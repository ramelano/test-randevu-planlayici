import { describe, expect, it } from 'vitest'
import { countActiveTests, loadByPsychologist } from '../fairness'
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
