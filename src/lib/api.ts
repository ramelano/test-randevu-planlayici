import { supabase } from './supabase'
import { pairGroupIds } from './pdfParser'
import { comboBookingRows } from './schedule'
import type {
  ParsedPdf,
  PsychologistId,
  SlotRecord,
  TestType,
  UploadRecord,
} from './types'

export async function fetchSlots(): Promise<SlotRecord[]> {
  const { data, error } = await supabase
    .from('trp_slots')
    .select('id, psychologist, slot_date, slot_time, status, test_type, group_id, block_reason, source, updated_at')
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
}): Promise<void> {
  if (params.testType === 'WISC-R + CPT') {
    throw new Error('WISC-R + CPT eşleşmesi ayrı kaydedilmelidir.')
  }
  const groupId = params.times.length > 1 ? crypto.randomUUID() : null
  const rows = params.times.map((time) => ({
    psychologist: params.psychologist,
    slot_date: params.date,
    slot_time: time,
    status: 'booked' as const,
    test_type: params.testType,
    group_id: groupId,
    block_reason: null,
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
}): Promise<void> {
  const rows = comboBookingRows({
    ...params,
    groupId: crypto.randomUUID(),
  })
  const { error } = await supabase.from('trp_slots').insert(rows)
  if (error) throw error
}

export async function cancelBooking(slot: SlotRecord): Promise<void> {
  if (slot.group_id) {
    const { error } = await supabase.from('trp_slots').delete().eq('group_id', slot.group_id)
    if (error) throw error
    return
  }
  const { error } = await supabase
    .from('trp_slots')
    .delete()
    .eq('psychologist', slot.psychologist)
    .eq('slot_date', slot.slot_date)
    .eq('slot_time', slot.slot_time)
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

export async function applyParsedPdf(
  parsed: ParsedPdf,
  existing: SlotRecord[],
  mode: 'pdf' | 'keep-manual',
): Promise<void> {
  const conflicts = mode === 'keep-manual' ? findManualConflicts(existing, parsed) : []
  const kept = existing.filter(
    (slot) =>
      slot.psychologist === parsed.psychologist &&
      conflicts.some(
        (conflict) => conflict.slot_date === slot.slot_date && conflict.slot_time === slot.slot_time,
      ),
  )

  const { error: deleteError } = await supabase
    .from('trp_slots')
    .delete()
    .eq('psychologist', parsed.psychologist)
    .gte('slot_date', parsed.date_from)
    .lte('slot_date', parsed.date_to)
  if (deleteError) throw deleteError

  const paired = pairGroupIds(parsed.slots)
  const insertRows = [
    ...paired.map((slot) => ({
      psychologist: parsed.psychologist,
      slot_date: slot.slot_date,
      slot_time: slot.slot_time,
      status: slot.status,
      test_type: slot.test_type,
      group_id: slot.group_id,
      block_reason: slot.block_reason,
      source: 'pdf' as const,
      updated_at: new Date().toISOString(),
    })),
    ...kept.map((slot) => ({
      psychologist: slot.psychologist,
      slot_date: slot.slot_date,
      slot_time: slot.slot_time,
      status: slot.status,
      test_type: slot.test_type,
      group_id: slot.group_id,
      block_reason: slot.block_reason,
      source: 'manual' as const,
      updated_at: new Date().toISOString(),
    })),
  ]

  if (insertRows.length > 0) {
    const { error: insertError } = await supabase.from('trp_slots').insert(insertRows)
    if (insertError) throw insertError
  }

  const { error: uploadError } = await supabase.from('trp_uploads').insert({
    psychologist: parsed.psychologist,
    date_from: parsed.date_from,
    date_to: parsed.date_to,
    booked_count: parsed.booked_count,
    blocked_count: parsed.blocked_count,
  })
  if (uploadError) throw uploadError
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
