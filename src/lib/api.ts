import { supabase } from './supabase'
import { pairGroupIds } from './pdfParser'
import { comboBookingRows } from './schedule'
import type {
  ParsedPdf,
  PsychologistId,
  SlotRecord,
  StoredTestType,
  TestType,
  UploadRecord,
} from './types'

export type PdfSlotInsert = {
  psychologist: PsychologistId
  slot_date: string
  slot_time: string
  status: SlotRecord['status']
  test_type: SlotRecord['test_type']
  group_id: string | null
  block_reason: string | null
  note: string | null
  source: SlotRecord['source']
  updated_at: string
}

export function normalizeSlotNote(note: string | null | undefined): string | null {
  const trimmed = (note ?? '').trim().slice(0, 200)
  return trimmed ? trimmed : null
}

export async function fetchSlots(): Promise<SlotRecord[]> {
  const { data, error } = await supabase
    .from('trp_slots')
    .select('id, psychologist, slot_date, slot_time, status, test_type, group_id, block_reason, note, source, updated_at')
    .order('slot_date', { ascending: true })
  if (error) throw error
  return (data ?? []) as SlotRecord[]
}

export async function fetchUploads(): Promise<UploadRecord[]> {
  const { data, error } = await supabase
    .from('trp_uploads')
    .select('id, psychologist, date_from, date_to, booked_count, blocked_count, uploaded_at')
    .order('uploaded_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as UploadRecord[]
}

export async function bookSlots(params: {
  psychologist: PsychologistId
  date: string
  times: string[]
  testType: TestType
  note?: string | null
}): Promise<void> {
  if (params.testType === 'WISC-R + CPT') {
    throw new Error('WISC-R + CPT eşleşmesi ayrı kaydedilmelidir.')
  }
  const groupId = params.times.length > 1 ? crypto.randomUUID() : null
  const note = normalizeSlotNote(params.note)
  const rows = params.times.map((time) => ({
    psychologist: params.psychologist,
    slot_date: params.date,
    slot_time: time,
    status: 'booked' as const,
    test_type: params.testType,
    group_id: groupId,
    block_reason: null,
    note,
    source: 'manual' as const,
    updated_at: new Date().toISOString(),
  }))
  const { error } = await supabase.from('trp_slots').insert(rows)
  if (error) throw error
}

export async function bookComboSlots(params: {
  wiscPsychologist: PsychologistId
  date: string
  wiscTime: string
  cptTime: string
  note?: string | null
}): Promise<void> {
  const rows = comboBookingRows({
    ...params,
    groupId: crypto.randomUUID(),
    note: normalizeSlotNote(params.note),
  })
  const { error } = await supabase.from('trp_slots').insert(rows)
  if (error) throw error
}

export async function cancelBooking(slot: SlotRecord): Promise<void> {
  const { error } = await supabase.rpc('trp_delete_slot', {
    p_psychologist: slot.psychologist,
    p_slot_date: slot.slot_date,
    p_slot_time: slot.slot_time,
    p_group_id: slot.group_id ?? null,
  })
  if (error) throw error
}

export async function blockSlots(params: {
  psychologist: PsychologistId
  date: string
  times: string[]
  reason: string
}): Promise<void> {
  const reason = params.reason.trim().slice(0, 32) || 'MANUEL'
  const rows = params.times.map((time) => ({
    psychologist: params.psychologist,
    slot_date: params.date,
    slot_time: time,
    status: 'blocked' as const,
    test_type: null,
    group_id: null,
    block_reason: reason,
    source: 'manual' as const,
    updated_at: new Date().toISOString(),
  }))
  const { error } = await supabase.from('trp_slots').upsert(rows, {
    onConflict: 'psychologist,slot_date,slot_time',
  })
  if (error) throw error
}

export async function clearSlot(slot: SlotRecord): Promise<void> {
  await cancelBooking(slot)
}

export async function updateSlotDetails(
  slot: SlotRecord,
  updates: { note: string | null; testType?: StoredTestType | null; blockReason?: string | null },
): Promise<void> {
  const blockReason =
    updates.blockReason !== undefined
      ? updates.blockReason?.trim().slice(0, 32) || null
      : slot.block_reason
  const { error } = await supabase.from('trp_slots').upsert(
    {
      psychologist: slot.psychologist,
      slot_date: slot.slot_date,
      slot_time: slot.slot_time,
      status: slot.status,
      test_type: updates.testType !== undefined ? updates.testType : slot.test_type,
      group_id: slot.group_id,
      block_reason: blockReason,
      note: normalizeSlotNote(updates.note),
      source: slot.source,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'psychologist,slot_date,slot_time' },
  )
  if (error) throw error
}

export type ManualConflict = {
  slot_date: string
  slot_time: string
}

export function findManualConflicts(
  existing: SlotRecord[],
  parsed: ParsedPdf,
): ManualConflict[] {
  const pdfKeys = new Set(parsed.slots.map((slot) => `${slot.slot_date}|${slot.slot_time}`))
  return existing
    .filter(
      (slot) =>
        slot.psychologist === parsed.psychologist &&
        slot.source === 'manual' &&
        slot.status === 'booked' &&
        slot.slot_date >= parsed.date_from &&
        slot.slot_date <= parsed.date_to &&
        !pdfKeys.has(`${slot.slot_date}|${slot.slot_time}`),
    )
    .map((slot) => ({ slot_date: slot.slot_date, slot_time: slot.slot_time }))
}

export function buildPdfApplySlots(
  parsed: ParsedPdf,
  existing: SlotRecord[],
  mode: 'pdf' | 'keep-manual',
  updatedAt = new Date().toISOString(),
): PdfSlotInsert[] {
  const conflicts = mode === 'keep-manual' ? findManualConflicts(existing, parsed) : []
  const kept = existing.filter(
    (slot) =>
      slot.psychologist === parsed.psychologist &&
      conflicts.some(
        (conflict) => conflict.slot_date === slot.slot_date && conflict.slot_time === slot.slot_time,
      ),
  )

  const paired = pairGroupIds(parsed.slots, parsed.psychologist)
  return [
    ...paired.map((slot) => ({
      psychologist: parsed.psychologist,
      slot_date: slot.slot_date,
      slot_time: slot.slot_time,
      status: slot.status,
      test_type: slot.test_type,
      group_id: slot.group_id,
      block_reason: slot.block_reason,
      note: slot.note ?? null,
      source: 'pdf' as const,
      updated_at: updatedAt,
    })),
    ...kept.map((slot) => ({
      psychologist: slot.psychologist,
      slot_date: slot.slot_date,
      slot_time: slot.slot_time,
      status: slot.status,
      test_type: slot.test_type,
      group_id: slot.group_id,
      block_reason: slot.block_reason,
      note: slot.note ?? null,
      source: 'manual' as const,
      updated_at: updatedAt,
    })),
  ]
}

export async function applyParsedPdf(
  parsed: ParsedPdf,
  existing: SlotRecord[],
  mode: 'pdf' | 'keep-manual',
): Promise<void> {
  const insertRows = buildPdfApplySlots(parsed, existing, mode)
  const { error } = await supabase.rpc('trp_apply_pdf', {
    p_psychologist: parsed.psychologist,
    p_date_from: parsed.date_from,
    p_date_to: parsed.date_to,
    p_booked_count: parsed.booked_count,
    p_blocked_count: parsed.blocked_count,
    p_slots: insertRows,
  })
  if (error) throw error
}

export function latestUploadByPsychologist(
  uploads: UploadRecord[],
): Partial<Record<PsychologistId, string>> {
  const latest: Partial<Record<PsychologistId, string>> = {}
  for (const upload of uploads) {
    if (!latest[upload.psychologist]) {
      latest[upload.psychologist] = upload.uploaded_at
    }
  }
  return latest
}
