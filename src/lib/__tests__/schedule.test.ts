import { describe, expect, it } from 'vitest'
import { minStartDate } from '../dates'
import { facultyWiscIvBlocked, findCandidates, rankBookings } from '../recommend'
import {
  bookingTimes,
  eligiblePsychologists,
  facultyAllows,
  slotCompatible,
  slotsForPsychologist,
} from '../schedule'
import type { SlotRecord } from '../types'

const TODAY = '2026-12-23'

describe('psychologist schedules', () => {
  it('closes weekends for everyone', () => {
    expect(slotsForPsychologist('meryem', '2027-01-02')).toEqual([])
    expect(slotsForPsychologist('gulcin', '2027-01-03')).toEqual([])
  })

  it('closes Gülçin Tuesday morning and all Wednesday', () => {
    expect(slotsForPsychologist('gulcin', '2027-01-05')).toEqual([
      '13:15',
      '13:45',
      '14:15',
      '14:45',
      '15:15',
      '15:45',
    ])
    expect(slotsForPsychologist('gulcin', '2027-01-06')).toEqual([])
    expect(slotsForPsychologist('gulcin', '2027-01-04')).toContain('08:30')
    expect(slotsForPsychologist('gulcin', '2027-01-04')).toContain('15:45')
  })

  it('uses the fixed team table Monday-Friday', () => {
    expect(slotsForPsychologist('meryem', '2027-01-04')).toEqual([
      '08:30',
      '09:30',
      '10:00',
      '11:00',
      '13:15',
      '14:15',
      '15:15',
      '15:45',
    ])
    expect(slotsForPsychologist('kubra', '2027-01-08')).toHaveLength(8)
    expect(slotsForPsychologist('evrim', '2027-01-07')).toHaveLength(8)
  })
})

describe('slot compatibility', () => {
  it('keeps AGTE off WISC-R slots and WISC-R off AGTE slots', () => {
    expect(slotCompatible('meryem', '2027-01-04', '09:30', 'WISC-R')).toBe(false)
    expect(slotCompatible('meryem', '2027-01-04', '08:30', 'AGTE')).toBe(false)
    expect(slotCompatible('meryem', '2027-01-04', '08:30', 'WISC-R')).toBe(true)
    expect(slotCompatible('meryem', '2027-01-04', '09:30', 'AGTE')).toBe(true)
  })

  it('restricts Stanford-Binet away from Kübra', () => {
    expect(eligiblePsychologists('Stanford-Binet')).toEqual(['meryem', 'evrim', 'gulcin'])
    expect(slotCompatible('kubra', '2027-01-04', '08:30', 'Stanford-Binet')).toBe(false)
    expect(slotCompatible('meryem', '2027-01-04', '08:30', 'Stanford-Binet')).toBe(true)
    expect(slotCompatible('evrim', '2027-01-04', '10:00', 'Stanford-Binet')).toBe(true)
  })

  it('allows WISC-IV only for Meryem and Kübra at 13:15+14:15', () => {
    expect(eligiblePsychologists('WISC-IV')).toEqual(['meryem', 'kubra'])
    expect(bookingTimes('meryem', '2027-01-04', '13:15', 'WISC-IV')).toEqual(['13:15', '14:15'])
    expect(bookingTimes('kubra', '2027-01-04', '13:15', 'WISC-IV')).toEqual(['13:15', '14:15'])
    expect(slotCompatible('evrim', '2027-01-04', '13:15', 'WISC-IV')).toBe(false)
    expect(slotCompatible('gulcin', '2027-01-04', '13:15', 'WISC-IV')).toBe(false)
    expect(slotCompatible('meryem', '2027-01-04', '14:15', 'WISC-IV')).toBe(false)
  })

  it('requires Gülçin WISC-R/Stanford to use two consecutive same-half-day slots', () => {
    expect(bookingTimes('gulcin', '2027-01-04', '08:30', 'WISC-R')).toEqual(['08:30', '09:00'])
    expect(bookingTimes('gulcin', '2027-01-04', '10:30', 'Stanford-Binet')).toEqual(['10:30', '11:00'])
    expect(bookingTimes('gulcin', '2027-01-04', '11:00', 'WISC-R')).toBeNull()
    expect(bookingTimes('gulcin', '2027-01-04', '15:45', 'WISC-R')).toBeNull()
    expect(bookingTimes('gulcin', '2027-01-04', '13:15', 'WISC-R')).toEqual(['13:15', '13:45'])
    expect(slotCompatible('gulcin', '2027-01-05', '08:30', 'AGTE')).toBe(false)
    expect(bookingTimes('gulcin', '2027-01-04', '09:00', 'CPT')).toEqual(['09:00'])
  })

  it('limits CPT to Gülçin', () => {
    expect(eligiblePsychologists('CPT')).toEqual(['gulcin'])
    expect(slotCompatible('meryem', '2027-01-04', '09:30', 'CPT')).toBe(false)
  })
})

describe('+11 day minimum and custom dates', () => {
  it('defaults the minimum start date to today plus 11 days', () => {
    expect(minStartDate('2026-12-23')).toBe('2027-01-03')
  })

  it('does not offer slots before the chosen start date', () => {
    const found = findCandidates([], {
      testType: 'AGTE',
      startDate: '2027-01-07',
      doctorRule: 'assistant',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 3,
    })
    expect(found.every((item) => item.date >= '2027-01-07')).toBe(true)
    expect(found.some((item) => item.date === '2027-01-07')).toBe(true)
  })
})

describe('doctor scheduling rules', () => {
  it('allows assistant patients on Friday and in the afternoon', () => {
    expect(facultyAllows('2027-01-08', ['13:15'], 'assistant')).toBe(true)
    expect(facultyAllows('2027-01-04', ['13:15', '14:15'], 'assistant')).toBe(true)

    const found = findCandidates([], {
      testType: 'WISC-R',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 7,
    })
    expect(found.some((item) => item.date === '2027-01-08')).toBe(true)
    expect(found.some((item) => item.times.includes('13:15'))).toBe(true)
    expect(found.some((item) => item.times.includes('08:30'))).toBe(true)
  })

  it('closes Friday and afternoon slots for Dr. Ömer / Dr. Necati', () => {
    expect(facultyAllows('2027-01-08', ['08:30'], 'omer_necati')).toBe(false)
    expect(facultyAllows('2027-01-04', ['13:15'], 'omer_necati')).toBe(false)
    expect(facultyAllows('2027-01-04', ['08:30'], 'omer_necati')).toBe(true)

    const found = findCandidates([], {
      testType: 'WISC-R',
      startDate: '2027-01-04',
      doctorRule: 'omer_necati',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 7,
    })
    expect(found.every((item) => item.date !== '2027-01-08')).toBe(true)
    expect(found.every((item) => item.times.every((time) => time < '13:00'))).toBe(true)
    expect(found.some((item) => item.date === '2027-01-04' && item.times.includes('08:30'))).toBe(true)
    expect(found.some((item) => item.date === '2027-01-07' && item.times.includes('10:00'))).toBe(true)
  })

  it('closes only Friday for Dr. Fatma / Dr. Hurşit and keeps weekday afternoons open', () => {
    expect(facultyAllows('2027-01-08', ['08:30'], 'fatma_hursit')).toBe(false)
    expect(facultyAllows('2027-01-08', ['13:15'], 'fatma_hursit')).toBe(false)
    expect(facultyAllows('2027-01-04', ['13:15'], 'fatma_hursit')).toBe(true)
    expect(facultyAllows('2027-01-07', ['14:15'], 'fatma_hursit')).toBe(true)

    const found = findCandidates([], {
      testType: 'WISC-R',
      startDate: '2027-01-04',
      doctorRule: 'fatma_hursit',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 7,
    })
    expect(found.every((item) => item.date !== '2027-01-08')).toBe(true)
    expect(found.some((item) => item.date === '2027-01-04' && item.times.includes('08:30'))).toBe(true)
    expect(found.some((item) => item.date === '2027-01-04' && item.times.includes('13:15'))).toBe(true)
    expect(found.some((item) => item.date === '2027-01-07' && item.times.includes('14:15'))).toBe(true)
  })

  it('keeps AGTE, CPT, and Stanford-Binet aligned with each doctor rule', () => {
    const assistantAgte = findCandidates([], {
      testType: 'AGTE',
      startDate: '2027-01-08',
      doctorRule: 'assistant',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 0,
    })
    expect(assistantAgte.some((item) => item.times.includes('15:15'))).toBe(true)

    const omerAgte = findCandidates([], {
      testType: 'AGTE',
      startDate: '2027-01-07',
      doctorRule: 'omer_necati',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 1,
    })
    expect(omerAgte.every((item) => item.date !== '2027-01-08')).toBe(true)
    expect(omerAgte.every((item) => item.times.every((time) => time < '13:00'))).toBe(true)
    expect(omerAgte.some((item) => item.times.includes('09:30'))).toBe(true)

    const fatmaAgte = findCandidates([], {
      testType: 'AGTE',
      startDate: '2027-01-07',
      doctorRule: 'fatma_hursit',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 1,
    })
    expect(fatmaAgte.every((item) => item.date !== '2027-01-08')).toBe(true)
    expect(fatmaAgte.some((item) => item.date === '2027-01-07' && item.times.includes('15:15'))).toBe(true)

    const omerTuesdayCpt = findCandidates([], {
      testType: 'CPT',
      startDate: '2027-01-05',
      doctorRule: 'omer_necati',
      psychologistFilter: 'gulcin',
      today: TODAY,
      horizonDays: 0,
    })
    expect(omerTuesdayCpt).toEqual([])

    const fatmaTuesdayCpt = findCandidates([], {
      testType: 'CPT',
      startDate: '2027-01-05',
      doctorRule: 'fatma_hursit',
      psychologistFilter: 'gulcin',
      today: TODAY,
      horizonDays: 0,
    })
    expect(fatmaTuesdayCpt.some((item) => item.times.includes('13:15'))).toBe(true)

    const fatmaStanford = findCandidates([], {
      testType: 'Stanford-Binet',
      startDate: '2027-01-07',
      doctorRule: 'fatma_hursit',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 1,
    })
    expect(fatmaStanford.every((item) => item.date !== '2027-01-08')).toBe(true)
    expect(fatmaStanford.some((item) => item.times.includes('13:15'))).toBe(true)
  })

  it('blocks WISC-IV only for Dr. Ömer / Dr. Necati', () => {
    expect(facultyWiscIvBlocked('WISC-IV', 'omer_necati')).toBe(true)
    expect(facultyWiscIvBlocked('WISC-IV', 'fatma_hursit')).toBe(false)
    expect(facultyWiscIvBlocked('WISC-IV', 'assistant')).toBe(false)
    expect(facultyWiscIvBlocked('WISC-R', 'omer_necati')).toBe(false)

    const assistant = findCandidates([], {
      testType: 'WISC-IV',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 4,
    })
    expect(assistant.some((item) => item.date === '2027-01-08')).toBe(true)
    expect(assistant.every((item) => item.times.join(',') === '13:15,14:15')).toBe(true)

    const omer = findCandidates([], {
      testType: 'WISC-IV',
      startDate: '2027-01-04',
      doctorRule: 'omer_necati',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 10,
    })
    expect(omer).toEqual([])

    const fatma = findCandidates([], {
      testType: 'WISC-IV',
      startDate: '2027-01-04',
      doctorRule: 'fatma_hursit',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 4,
    })
    expect(fatma.length).toBeGreaterThan(0)
    expect(fatma.every((item) => item.date !== '2027-01-08')).toBe(true)
    expect(fatma.some((item) => item.date === '2027-01-04' && item.times.join(',') === '13:15,14:15')).toBe(
      true,
    )
    expect(fatma.some((item) => item.date === '2027-01-07')).toBe(true)
  })
})

describe('occupied slots', () => {
  it('does not recommend a booked WISC-IV pair', () => {
    const slots: SlotRecord[] = [
      {
        psychologist: 'meryem',
        slot_date: '2027-01-04',
        slot_time: '14:15',
        status: 'booked',
        test_type: 'WISC-R',
        group_id: null,
        block_reason: null,
        note: null,
        source: 'manual',
      },
    ]
    const found = findCandidates(slots, {
      testType: 'WISC-IV',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'meryem',
      today: TODAY,
      horizonDays: 0,
    })
    expect(found).toEqual([])
  })
})

describe('recommendation ranking', () => {
  it('returns a rationale on the first card', () => {
    const ranked = rankBookings([], {
      testType: 'AGTE',
      startDate: '2027-01-04',
      doctorRule: 'assistant',
      psychologistFilter: 'all',
      today: TODAY,
      horizonDays: 5,
    })
    expect(ranked[0]?.rationale.length).toBeGreaterThan(20)
  })
})
