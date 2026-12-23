import { describe, expect, it } from 'vitest'
import {
  comboBookingRows,
  comboGapMinutes,
  comboPairAllowed,
  gulcinSelfComboOptions,
  intervalsOverlap,
} from '../schedule'
import { findCandidates, formatComboLabel, groupRecommendationsByDate, rankBookings } from '../recommend'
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
    expect(comboPairAllowed('08:30', '09:30')).toBe(true)
    expect(comboPairAllowed('10:00', '11:00')).toBe(true)
  })

  it('allows short same-half-day waits up to 60 minutes when WISC-R is first', () => {
    expect(comboGapMinutes('08:30', '10:00')).toBe(30)
    expect(comboGapMinutes('10:00', '09:00')).toBe(30)
    expect(comboPairAllowed('08:30', '10:30')).toBe(true)
    expect(comboPairAllowed('08:30', '11:00')).toBe(false)
    expect(comboPairAllowed('10:00', '13:15')).toBe(false)
  })

  it('never allows CPT before WISC-R even when the gap would otherwise fit', () => {
    expect(comboPairAllowed('10:00', '09:30')).toBe(false)
    expect(comboPairAllowed('14:15', '13:45')).toBe(false)
    expect(comboPairAllowed('10:00', '09:00')).toBe(false)
    expect(comboPairAllowed('13:15', '13:15')).toBe(false)
  })
})

describe('WISC-R + CPT candidate search', () => {
  it('keeps CPT on the same day and always places WISC-R before CPT', () => {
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
    expect(found.every((item) => item.date === '2027-01-04')).toBe(true)
    expect(found.every((item) => item.combo?.wiscFirst === true)).toBe(true)
    expect(found.every((item) => (item.combo?.wiscTime ?? '') < (item.combo?.cptTime ?? ''))).toBe(true)
    expect(found.some((item) => (item.combo?.cptTime ?? '') < (item.combo?.wiscTime ?? ''))).toBe(false)
    expect(found.some((item) => item.combo?.wiscPsychologist !== 'gulcin')).toBe(true)
    expect(found.some((item) => item.combo?.wiscPsychologist === 'gulcin')).toBe(true)
  })

  it('never returns a CPT-first pair for any psychologist filter', () => {
    for (const psychologistFilter of ['all', 'meryem', 'kubra', 'evrim', 'gulcin'] as const) {
      const found = findCandidates([], {
        testType: 'WISC-R + CPT',
        startDate: '2027-01-04',
        doctorRule: 'assistant',
        psychologistFilter,
        today: TODAY,
        horizonDays: 10,
      })
      expect(found.length).toBeGreaterThan(0)
      expect(
        found.every(
          (item) =>
            item.combo?.wiscFirst === true &&
            (item.combo?.wiscTime ?? '') < (item.combo?.cptTime ?? '') &&
            item.times[0] === item.combo?.wiscTime,
        ),
      ).toBe(true)
    }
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
  it('ranks earliest date, then smallest gap, and always keeps WISC-R first', () => {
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

  it('ranks primary combo psychologists before the secondary self-combo on the same day', () => {
    const ranked = rankBookings([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'all',
      today: TODAY,
    })
    const monday = ranked.filter((item) => item.date === '2027-01-04')
    expect(monday.length).toBeGreaterThan(0)
    const firstSecondary = monday.findIndex((item) => item.psychologist === 'gulcin')
    const lastPrimary = monday.reduce(
      (last, item, index) => (item.psychologist === 'gulcin' ? last : index),
      -1,
    )
    expect(firstSecondary).toBeGreaterThan(-1)
    expect(lastPrimary).toBeGreaterThan(-1)
    expect(firstSecondary).toBeGreaterThan(lastPrimary)
    expect(monday.filter((item) => item.psychologist === 'gulcin').every((item) => item.secondaryPriority)).toBe(
      true,
    )
    expect(monday[0]?.psychologist).not.toBe('gulcin')
  })
})

describe('secondary combo eligibility and day grouping', () => {
  it('offers a same-psychologist WISC-R then CPT combo when CPT load is low', () => {
    const found = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'gulcin',
      today: TODAY,
      horizonDays: 0,
    })
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((item) => item.combo?.wiscPsychologist === 'gulcin')).toBe(true)
    expect(found.every((item) => item.times.length === 3)).toBe(true)
    expect(found.some((item) => item.combo?.wiscTime === '08:30' && item.combo.cptTime === '09:30')).toBe(
      true,
    )
    expect(gulcinSelfComboOptions('2027-01-04').some((item) => item.cptTime === '09:30')).toBe(true)
  })

  it('does not suggest the self-combo on a heavy CPT day', () => {
    const slots = [
      booked('gulcin', '2027-01-04', '10:30', { test_type: 'CPT' }),
      booked('gulcin', '2027-01-04', '11:00', { test_type: 'CPT' }),
    ]
    const found = findCandidates(slots, {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 0,
    })
    expect(found.some((item) => item.psychologist === 'gulcin')).toBe(false)
    expect(found.some((item) => item.combo?.wiscPsychologist === 'meryem')).toBe(true)
  })

  it('applies doctor-rule constraints to every slot of a self-combo', () => {
    const afternoonBlocked = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'omer_necati',
      psychologistFilter: 'gulcin',
      today: TODAY,
      horizonDays: 0,
    })
    expect(afternoonBlocked.length).toBeGreaterThan(0)
    expect(afternoonBlocked.every((item) => item.times.every((time) => time < '13:00'))).toBe(true)

    const friday = findCandidates([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-08',
      doctorRule: 'fatma_hursit',
      psychologistFilter: 'gulcin',
      today: TODAY,
      horizonDays: 0,
    })
    expect(friday).toEqual([])
  })

  it('books three shared-group rows for a same-psychologist combo', () => {
    const rows = comboBookingRows({
      wiscPsychologist: 'gulcin',
      date: '2027-01-04',
      wiscTime: '08:30',
      cptTime: '09:30',
      groupId: '44444444-4444-4444-4444-444444444444',
    })
    expect(rows.map((row) => `${row.slot_time}:${row.test_type}`)).toEqual([
      '08:30:WISC-R',
      '09:00:WISC-R',
      '09:30:CPT',
    ])
    expect(rows.every((row) => row.psychologist === 'gulcin')).toBe(true)
  })

  it('returns recommendations across several distinct days', () => {
    const ranked = rankBookings([], {
      testType: 'WISC-R + CPT',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'all',
      today: TODAY,
    })
    const groups = groupRecommendationsByDate(ranked)
    expect(groups.length).toBeGreaterThan(1)
    expect(groups.map((group) => group.date)).toEqual([...groups.map((group) => group.date)].sort())
    expect(groups.every((group) => group.items.every((item) => item.date === group.date))).toBe(true)
    expect(groups[0]?.date).toBe('2027-01-04')
  })

  it('groups ranked items by date in chronological order', () => {
    const groups = groupRecommendationsByDate([
      {
        psychologist: 'meryem',
        date: '2027-01-05',
        times: ['13:15'],
        testType: 'WISC-R',
        load: 0,
        rationale: '',
        secondaryPriority: false,
      },
      {
        psychologist: 'evrim',
        date: '2027-01-05',
        times: ['14:15'],
        testType: 'WISC-R',
        load: 0,
        rationale: '',
        secondaryPriority: false,
      },
      {
        psychologist: 'kubra',
        date: '2027-01-07',
        times: ['08:30'],
        testType: 'WISC-R',
        load: 0,
        rationale: '',
        secondaryPriority: false,
      },
    ])
    expect(groups).toHaveLength(2)
    expect(groups[0]?.date).toBe('2027-01-05')
    expect(groups[0]?.items).toHaveLength(2)
    expect(groups[1]?.date).toBe('2027-01-07')
    expect(groups[1]?.items).toHaveLength(1)
  })
})
