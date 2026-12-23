import { describe, expect, it } from 'vitest'
import {
  bookingTimes,
  buildOccupancy,
  eligibleTestLabel,
  eligibleTestsForSlot,
  eligibleTestsSummary,
} from '../schedule'
import type { SlotRecord } from '../types'

const MONDAY = '2027-01-04'
const TUESDAY = '2027-01-05'
const WEDNESDAY = '2027-01-06'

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
    test_type: 'AGTE',
    group_id: null,
    block_reason: null,
    note: null,
    source: 'manual',
    ...extra,
  }
}

function blocked(
  psychologist: SlotRecord['psychologist'],
  date: string,
  time: string,
): SlotRecord {
  return booked(psychologist, date, time, {
    status: 'blocked',
    test_type: null,
    block_reason: 'İZİN',
  })
}

function typesAt(
  slots: SlotRecord[],
  psychologist: SlotRecord['psychologist'],
  date: string,
  time: string,
): string[] {
  return eligibleTestsForSlot(buildOccupancy(slots), psychologist, date, time).map(
    (item) => item.testType,
  )
}

describe('eligible tests for a free slot', () => {
  it('lists single-slot and consecutive two-slot tests for Gülçin', () => {
    const eligible = eligibleTestsForSlot(buildOccupancy([]), 'gulcin', MONDAY, '08:30')
    expect(eligible.map((item) => item.testType)).toEqual([
      'WISC-R',
      'Stanford-Binet',
      'AGTE',
      'CPT',
    ])
    expect(eligible.find((item) => item.testType === 'WISC-R')).toMatchObject({
      slotCount: 2,
      times: ['08:30', '09:00'],
    })
    expect(eligible.find((item) => item.testType === 'Stanford-Binet')?.slotCount).toBe(2)
    expect(eligible.find((item) => item.testType === 'AGTE')?.slotCount).toBe(1)
    expect(eligible.find((item) => item.testType === 'CPT')?.slotCount).toBe(1)
    expect(eligible.map((item) => item.testType)).not.toContain('WISC-IV')
  })

  it('drops Gülçin two-slot tests when the next same-session slot is booked or blocked', () => {
    expect(typesAt([booked('gulcin', MONDAY, '09:00')], 'gulcin', MONDAY, '08:30')).toEqual([
      'AGTE',
      'CPT',
    ])
    expect(typesAt([blocked('gulcin', MONDAY, '09:00')], 'gulcin', MONDAY, '08:30')).toEqual([
      'AGTE',
      'CPT',
    ])
  })

  it('keeps Gülçin two-slot tests off the last morning slot before lunch', () => {
    expect(bookingTimes('gulcin', MONDAY, '11:00', 'WISC-R')).toBeNull()
    expect(typesAt([], 'gulcin', MONDAY, '11:00')).toEqual(['AGTE', 'CPT'])
    expect(typesAt([], 'gulcin', MONDAY, '10:30')).toEqual([
      'WISC-R',
      'Stanford-Binet',
      'AGTE',
      'CPT',
    ])
  })

  it('keeps Gülçin two-slot tests off the last afternoon slot', () => {
    expect(bookingTimes('gulcin', MONDAY, '15:45', 'Stanford-Binet')).toBeNull()
    expect(typesAt([], 'gulcin', MONDAY, '15:45')).toEqual(['AGTE', 'CPT'])
    expect(typesAt([], 'gulcin', MONDAY, '15:15')).toEqual([
      'WISC-R',
      'Stanford-Binet',
      'AGTE',
      'CPT',
    ])
  })

  it('uses only afternoon slots on Gülçin Tuesday and none on Wednesday', () => {
    expect(typesAt([], 'gulcin', TUESDAY, '13:15')).toEqual([
      'WISC-R',
      'Stanford-Binet',
      'AGTE',
      'CPT',
    ])
    expect(typesAt([], 'gulcin', TUESDAY, '08:30')).toEqual([])
    expect(typesAt([], 'gulcin', WEDNESDAY, '08:30')).toEqual([])
  })

  it('lists team single-slot tests from the fixed table', () => {
    expect(typesAt([], 'meryem', MONDAY, '08:30')).toEqual(['WISC-R', 'Stanford-Binet'])
    expect(typesAt([], 'meryem', MONDAY, '09:30')).toEqual(['AGTE'])
    expect(typesAt([], 'kubra', MONDAY, '08:30')).toEqual(['WISC-R'])
    expect(typesAt([], 'evrim', MONDAY, '10:00')).toEqual(['WISC-R', 'Stanford-Binet'])
    expect(typesAt([], 'meryem', MONDAY, '15:45')).toEqual(['AGTE'])
  })

  it('offers WISC-IV only at 13:15 when 14:15 is also free', () => {
    const open = eligibleTestsForSlot(buildOccupancy([]), 'meryem', MONDAY, '13:15')
    expect(open.map((item) => item.testType)).toEqual(['WISC-R', 'Stanford-Binet', 'WISC-IV'])
    expect(open.find((item) => item.testType === 'WISC-IV')).toMatchObject({
      slotCount: 2,
      times: ['13:15', '14:15'],
    })
    expect(open.find((item) => item.testType === 'WISC-R')?.slotCount).toBe(1)

    expect(typesAt([booked('meryem', MONDAY, '14:15')], 'meryem', MONDAY, '13:15')).toEqual([
      'WISC-R',
      'Stanford-Binet',
    ])
    expect(typesAt([blocked('kubra', MONDAY, '14:15')], 'kubra', MONDAY, '13:15')).toEqual(['WISC-R'])
    expect(typesAt([], 'meryem', MONDAY, '14:15')).toEqual(['WISC-R', 'Stanford-Binet'])
    expect(typesAt([], 'evrim', MONDAY, '13:15')).toEqual(['WISC-R', 'Stanford-Binet'])
    expect(typesAt([], 'gulcin', MONDAY, '13:15')).not.toContain('WISC-IV')
  })

  it('returns no tests when the starting slot itself is occupied', () => {
    expect(typesAt([booked('meryem', MONDAY, '08:30')], 'meryem', MONDAY, '08:30')).toEqual([])
    expect(typesAt([blocked('gulcin', MONDAY, '08:30')], 'gulcin', MONDAY, '08:30')).toEqual([])
  })

  it('labels two-slot tests and builds a hover summary', () => {
    const eligible = eligibleTestsForSlot(buildOccupancy([]), 'gulcin', MONDAY, '08:30')
    expect(eligible.map(eligibleTestLabel)).toEqual([
      'WISC-R (2 slot)',
      'Stanford-Binet (2 slot)',
      'AGTE',
      'CPT',
    ])
    expect(eligibleTestsSummary('08:30', eligible)).toBe(
      '08:30 Boş. Verilebilecek testler: WISC-R (2 slot), Stanford-Binet (2 slot), AGTE, CPT',
    )
    expect(eligibleTestsSummary('11:00', [])).toBe('11:00 Boş. Verilebilecek test yok.')
  })
})
