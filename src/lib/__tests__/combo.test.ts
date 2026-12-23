import { describe, expect, it } from 'vitest'
import { comboBookingRows, comboGapMinutes, comboPairAllowed, intervalsOverlap } from '../schedule'
import { findCandidates, formatComboLabel, rankBookings } from '../recommend'
import type { SlotRecord } from '../types'

const TODAY = '2026-12-23'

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

describe('WISC-R + CPT pairing rules', () => {
  it('rejects overlapping WISC-R and CPT intervals', () => {
    expect(intervalsOverlap('08:30', 60, '08:30', 30)).toBe(true)
    expect(intervalsOverlap('08:30', 60, '09:00', 30)).toBe(true)
    expect(comboPairAllowed('08:30', '08:30')).toBe(false)
    expect(comboPairAllowed('08:30', '09:00')).toBe(false)
    expect(comboGapMinutes('08:30', '09:00')).toBeNull()
  })

  it('allows the preferred zero-gap consecutive pairs', () => {
    expect(comboGapMinutes('08:30', '09:30')).toBe(0)
    expect(comboGapMinutes('10:00', '11:00')).toBe(0)
    expect(comboGapMinutes('13:15', '14:15')).toBe(0)
    expect(comboGapMinutes('14:15', '15:15')).toBe(0)
    expect(comboGapMinutes('10:00', '09:30')).toBe(0)
    expect(comboGapMinutes('14:15', '13:45')).toBe(0)
  })

  it('allows short same-half-day waits up to 60 minutes', () => {
    expect(comboGapMinutes('08:30', '10:00')).toBe(30)
    expect(comboGapMinutes('10:00', '09:00')).toBe(30)
    expect(comboPairAllowed('08:30', '10:30')).toBe(true)
    expect(comboPairAllowed('08:30', '11:00')).toBe(false)
    expect(comboPairAllowed('10:00', '13:15')).toBe(false)
  })
})

describe('WISC-R + CPT candidate search', () => {
  it('never assigns WISC-R to Gülçin and keeps CPT on Gülçin the same day', () => {
    const found = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 0,
    })
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((item) => item.combo)).toBe(true)
    expect(found.every((item) => item.combo?.wiscPsychologist !== 'gulcin')).toBe(true)
    expect(found.every((item) => item.date === '2027-01-04')).toBe(true)
    expect(found.some((item) => item.psychologist === 'gulcin')).toBe(false)
  })

  it('does not offer combo slots on Wednesday when Gülçin is closed', () => {
    const found = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-06',
      doctorRule: 'assistant',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 0,
    })
    expect(found).toEqual([])
  })

  it('does not pair Tuesday morning WISC-R because Gülçin morning is closed', () => {
    const found = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-05',
      doctorRule: 'assistant',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 0,
    })
    expect(found.every((item) => (item.combo?.wiscTime ?? '') >= '13:00')).toBe(true)
    expect(found.some((item) => item.combo?.wiscTime === '08:30')).toBe(false)
  })

  it('respects the selected start date and Dr. Ömer / Dr. Necati rule', () => {
    const found = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-07',
      doctorRule: 'omer_necati',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 3,
    })
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((item) => item.date >= '2027-01-07')).toBe(true)
    expect(found.every((item) => item.date !== '2027-01-08')).toBe(true)
    expect(found.every((item) => (item.combo?.wiscTime ?? '') < '13:00')).toBe(true)
    expect(found.every((item) => (item.combo?.cptTime ?? '') < '13:00')).toBe(true)
  })

  it('allows assistant combo slots on Friday and in the afternoon', () => {
    const friday = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-08',
      doctorRule: 'assistant',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 0,
    })
    expect(friday.length).toBeGreaterThan(0)
    expect(friday.some((item) => (item.combo?.wiscTime ?? '') >= '13:00')).toBe(true)

    const monday = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 0,
    })
    expect(monday.some((item) => item.combo?.wiscTime === '13:15')).toBe(true)
    expect(monday.some((item) => item.combo?.cptTime === '14:15')).toBe(true)
  })

  it('requires both WISC-R and CPT combo slots to be Monday-Thursday mornings for Dr. Ömer / Dr. Necati', () => {
    const monday = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'omer_necati',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 0,
    })
    expect(monday.length).toBeGreaterThan(0)
    expect(monday.every((item) => (item.combo?.wiscTime ?? '') < '13:00')).toBe(true)
    expect(monday.every((item) => (item.combo?.cptTime ?? '') < '13:00')).toBe(true)

    const tuesday = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-05',
      doctorRule: 'omer_necati',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 0,
    })
    expect(tuesday).toEqual([])

    const friday = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-08',
      doctorRule: 'omer_necati',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 0,
    })
    expect(friday).toEqual([])
  })

  it('blocks only Friday combo slots for Dr. Fatma / Dr. Hurşit and keeps weekday afternoons open', () => {
    const thursday = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-07',
      doctorRule: 'fatma_hursit',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 0,
    })
    expect(thursday.some((item) => item.combo?.wiscTime === '08:30')).toBe(true)
    expect(thursday.some((item) => item.combo?.wiscTime === '13:15')).toBe(true)
    expect(thursday.some((item) => (item.combo?.cptTime ?? '') >= '13:00')).toBe(true)

    const tuesday = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-05',
      doctorRule: 'fatma_hursit',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 0,
    })
    expect(tuesday.length).toBeGreaterThan(0)
    expect(tuesday.every((item) => (item.combo?.wiscTime ?? '') >= '13:00')).toBe(true)

    const friday = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-08',
      doctorRule: 'fatma_hursit',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 0,
    })
    expect(friday).toEqual([])
  })

  it('skips occupied WISC-R or CPT slots', () => {
    const slots = [
      booked('meryem', '2027-01-04', '08:30'),
      booked('gulcin', '2027-01-04', '09:30', { test_type: 'CPT' }),
    ]
    const found = findCandidates(slots, {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 0,
    })
    expect(found.some((item) => item.combo?.wiscTime === '08:30' && item.combo.cptTime === '09:30')).toBe(
      false,
    )
    expect(found.some((item) => item.combo?.wiscTime === '08:30')).toBe(false)
  })
})

describe('WISC-R + CPT ranking and labels', () => {
  it('ranks earliest date, then smallest gap, then WISC-R first on a zero-minute tie', () => {
    const ranked = rankBookings([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 0,
    })
    expect(ranked[0]?.date).toBe('2027-01-04')
    expect(ranked[0]?.combo?.gapMinutes).toBe(0)
    expect(ranked[0]?.combo?.wiscFirst).toBe(true)
    expect(ranked[0]?.combo?.wiscTime).toBe('08:30')
    expect(ranked[0]?.combo?.cptTime).toBe('09:30')
    expect(formatComboLabel(ranked[0]!)).toBe(
      '08:30 WISC-R (Psk. Meryem Sunay) → 09:30 CPT (Psk. Gülçin Naltekin)',
    )
  })

  it('prefers a later zero-gap pair over an earlier longer wait on the same day', () => {
    const slots = [booked('gulcin', '2027-01-04', '09:30', { test_type: 'CPT' })]
    const ranked = rankBookings(slots, {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'evrim',
      today: TODAY,
      horizonDays: 0,
    })
    expect(ranked[0]?.combo?.gapMinutes).toBe(0)
    expect(ranked[0]?.combo?.wiscTime).toBe('10:00')
    expect(ranked[0]?.combo?.cptTime).toBe('11:00')
  })

  it('uses fairness among Meryem, Kübra, and Evrim after date and gap', () => {
    const slots = [
      booked('meryem', '2026-12-20', '08:30'),
      booked('meryem', '2026-12-21', '10:00'),
      booked('kubra', '2026-12-22', '08:30'),
    ]
    const ranked = rankBookings(slots, {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 0,
    })
    expect(ranked[0]?.combo?.gapMinutes).toBe(0)
    expect(ranked[0]?.psychologist).toBe('evrim')
  })

  it('builds two shared-group booking rows with anonymous test types', () => {
    const rows = comboBookingRows({
      wiscPsychologist: 'kubra',
      date: '2027-01-04',
      wiscTime: '10:00',
      cptTime: '11:00',
      groupId: '11111111-1111-1111-1111-111111111111',
    })
    expect(rows).toHaveLength(2)
    expect(rows[0]).toMatchObject({
      psychologist: 'kubra',
      slot_time: '10:00',
      test_type: 'WISC-R',
      group_id: '11111111-1111-1111-1111-111111111111',
    })
    expect(rows[1]).toMatchObject({
      psychologist: 'gulcin',
      slot_time: '11:00',
      test_type: 'CPT',
      group_id: '11111111-1111-1111-1111-111111111111',
    })
  })
})
