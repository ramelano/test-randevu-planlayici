import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ParsedPdf, SlotRecord } from '../types'

const rpc = vi.fn()

vi.mock('../supabase', () => ({
  supabase: {
    rpc: (...args: unknown[]) => rpc(...args),
    from: vi.fn(),
  },
}))

const { applyParsedPdf, buildPdfApplySlots, cancelBooking, findManualConflicts } = await import('../api')

const parsed: ParsedPdf = {
  psychologist: 'gulcin',
  date_from: '2027-01-04',
  date_to: '2027-01-05',
  booked_count: 2,
  blocked_count: 1,
  slots: [
    {
      slot_date: '2027-01-04',
      slot_time: '08:30',
      status: 'booked',
      test_type: 'WISC-R',
      group_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      block_reason: null,
      note: null,
    },
    {
      slot_date: '2027-01-04',
      slot_time: '09:00',
      status: 'booked',
      test_type: 'WISC-R',
      group_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      block_reason: null,
      note: null,
    },
    {
      slot_date: '2027-01-05',
      slot_time: '13:15',
      status: 'blocked',
      test_type: null,
      group_id: null,
      block_reason: 'İZİN',
      note: null,
    },
  ],
}

const manualKept: SlotRecord = {
  psychologist: 'gulcin',
  slot_date: '2027-01-04',
  slot_time: '10:00',
  status: 'booked',
  test_type: 'AGTE',
  group_id: null,
  block_reason: null,
  note: null,
  source: 'manual',
}

describe('PDF apply and slot delete RPCs', () => {
  beforeEach(() => {
    rpc.mockReset()
    rpc.mockResolvedValue({ data: null, error: null })
  })

  it('finds manual bookings that the PDF leaves empty', () => {
    expect(findManualConflicts([manualKept], parsed)).toEqual([
      { slot_date: '2027-01-04', slot_time: '10:00' },
    ])
  })

  it('keeps conflicting manual slots in the RPC payload when requested', () => {
    const rows = buildPdfApplySlots(parsed, [manualKept], 'keep-manual', '2026-12-23T00:00:00.000Z')
    expect(rows).toHaveLength(4)
    expect(rows[0]).toMatchObject({
      slot_time: '08:30',
      group_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      source: 'pdf',
    })
    expect(rows[1]).toMatchObject({
      slot_time: '09:00',
      group_id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      source: 'pdf',
    })
    expect(rows[3]).toMatchObject({
      psychologist: 'gulcin',
      slot_date: '2027-01-04',
      slot_time: '10:00',
      source: 'manual',
      test_type: 'AGTE',
      note: null,
    })
  })

  it('drops conflicting manual slots when the PDF is authoritative', () => {
    const rows = buildPdfApplySlots(parsed, [manualKept], 'pdf', '2026-12-23T00:00:00.000Z')
    expect(rows).toHaveLength(3)
    expect(rows.every((row) => row.source === 'pdf')).toBe(true)
    expect(rows.filter((row) => row.group_id === 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')).toHaveLength(2)
  })

  it('saves a parsed PDF through trp_apply_pdf instead of table delete/insert', async () => {
    await applyParsedPdf(parsed, [manualKept], 'keep-manual')
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(rpc.mock.calls[0]?.[0]).toBe('trp_apply_pdf')
    expect(rpc.mock.calls[0]?.[1]).toMatchObject({
      p_psychologist: 'gulcin',
      p_date_from: '2027-01-04',
      p_date_to: '2027-01-05',
      p_booked_count: 2,
      p_blocked_count: 1,
    })
    const slots = rpc.mock.calls[0]?.[1]?.p_slots as Array<{
      slot_time: string
      source: string
      group_id: string | null
    }>
    expect(slots.map((slot) => `${slot.slot_time}:${slot.source}`)).toEqual([
      '08:30:pdf',
      '09:00:pdf',
      '13:15:pdf',
      '10:00:manual',
    ])
    expect(slots[0]?.group_id).toBe('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
    expect(slots[1]?.group_id).toBe('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa')
  })

  it('throws the RPC error when PDF save fails', async () => {
    const failure = { message: 'permission denied for function trp_apply_pdf', code: '42501' }
    rpc.mockResolvedValue({ data: null, error: failure })
    await expect(applyParsedPdf(parsed, [], 'pdf')).rejects.toEqual(failure)
  })

  it('cancels a booking through trp_delete_slot', async () => {
    await cancelBooking({
      psychologist: 'meryem',
      slot_date: '2027-01-04',
      slot_time: '08:30',
      status: 'booked',
      test_type: 'WISC-R',
      group_id: '11111111-1111-1111-1111-111111111111',
      block_reason: null,
      note: null,
      source: 'manual',
    })
    expect(rpc).toHaveBeenCalledWith('trp_delete_slot', {
      p_psychologist: 'meryem',
      p_slot_date: '2027-01-04',
      p_slot_time: '08:30',
      p_group_id: '11111111-1111-1111-1111-111111111111',
    })
  })

  it('passes a null group id when cancelling a single slot', async () => {
    await cancelBooking({
      psychologist: 'evrim',
      slot_date: '2027-01-06',
      slot_time: '09:00',
      status: 'blocked',
      test_type: null,
      group_id: null,
      block_reason: 'KAPALI',
      note: null,
      source: 'pdf',
    })
    expect(rpc).toHaveBeenCalledWith('trp_delete_slot', {
      p_psychologist: 'evrim',
      p_slot_date: '2027-01-06',
      p_slot_time: '09:00',
      p_group_id: null,
    })
  })
})
