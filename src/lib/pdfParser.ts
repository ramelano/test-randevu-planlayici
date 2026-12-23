import { parseTrDate, normalizeTime } from './dates'
import { bookingTimes, consecutivePair, defaultTestForSlot } from './schedule'
import type {
  ParsedPdf,
  ParsedSlot,
  PdfTextItem,
  PsychologistId,
  SlotStatus,
  StoredTestType,
  TestType,
} from './types'

const PII_KEYS = [
  'patient',
  'patientName',
  'hasta',
  'dosya',
  'fileNo',
  'file_no',
  'gender',
  'cinsiyet',
  'doctor',
  'doktor',
  'hekim',
]

export function normalizeTr(value: string): string {
  return value
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'I')
    .replace(/ş/g, 's')
    .replace(/Ş/g, 'S')
    .replace(/ğ/g, 'g')
    .replace(/Ğ/g, 'G')
    .replace(/ü/g, 'u')
    .replace(/Ü/g, 'U')
    .replace(/ö/g, 'o')
    .replace(/Ö/g, 'O')
    .replace(/ç/g, 'c')
    .replace(/Ç/g, 'C')
    .toUpperCase()
}

export function detectPsychologist(text: string): PsychologistId | null {
  const normalized = normalizeTr(text).replace(/[^A-Z\s]/g, ' ').replace(/\s+/g, ' ')
  if (normalized.includes('GULCIN') && normalized.includes('NALTEKIN')) return 'gulcin'
  if (normalized.includes('MERYEM') && normalized.includes('SUNAY')) return 'meryem'
  if (normalized.includes('KUBRA') && (normalized.includes('ARSLAN') || normalized.includes('TEDIKOGLU'))) {
    return 'kubra'
  }
  if (normalized.includes('EVRIM') && normalized.includes('UNEL')) return 'evrim'
  if (normalized.includes('PSIKOLOG GULCIN')) return 'gulcin'
  if (normalized.includes('PSIKOLOG MERYEM')) return 'meryem'
  if (normalized.includes('PSIKOLOG KUBRA')) return 'kubra'
  if (normalized.includes('PSIKOLOG EVRIM')) return 'evrim'
  return null
}

export function groupTextItems(items: PdfTextItem[], tolerance = 3.5): string[] {
  const rows: { y: number; items: PdfTextItem[] }[] = []
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x)

  for (const item of sorted) {
    if (!item.str.trim()) continue
    const row = rows.find((candidate) => Math.abs(candidate.y - item.y) <= tolerance)
    if (row) {
      row.items.push(item)
      row.y = (row.y * (row.items.length - 1) + item.y) / row.items.length
    } else {
      rows.push({ y: item.y, items: [item] })
    }
  }

  return rows
    .sort((a, b) => b.y - a.y)
    .map((row) =>
      row.items
        .sort((a, b) => a.x - b.x)
        .map((item) => item.str.trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
}

const FILE_NO_RE = /\b\d{5,}\b/
const GENDER_RE = /\b(ERKEK|KADIN)\b/
const ACTIVITY_MARKERS = ['DERS', 'TOPLANTI', 'KONGRE', 'EGITIM', 'SINAV', 'RAPOR'] as const

function contentAfterSlot(normalized: string): string {
  const muayeneMatch = /\bMUAYENE\b/.exec(normalized)
  if (muayeneMatch && muayeneMatch.index !== undefined) {
    return normalized.slice(muayeneMatch.index + muayeneMatch[0].length).trim()
  }

  const withoutDate = normalized.replace(/^\d{2}\.\d{2}\.\d{4}(?:\s+0)?\s*/, '').trim()
  const times = [...withoutDate.matchAll(/\b\d{1,2}:\d{2}\b/g)]
  if (times.length >= 2) {
    const endTime = times[1]
    return withoutDate.slice((endTime.index ?? 0) + endTime[0].length).trim()
  }
  if (times.length === 1) {
    const startTime = times[0]
    return withoutDate.slice((startTime.index ?? 0) + startTime[0].length).trim()
  }
  return withoutDate
}

function splitOnOtomasyon(content: string): { beforeOtomasyon: string; afterOtomasyon: string } {
  const match = /\bOTOMASYON\b/.exec(content)
  if (!match || match.index === undefined) {
    return { beforeOtomasyon: content.trim(), afterOtomasyon: '' }
  }
  return {
    beforeOtomasyon: content.slice(0, match.index).trim(),
    afterOtomasyon: content.slice(match.index + match[0].length).trim(),
  }
}

function isPlaceholderName(namePart: string): boolean {
  const trimmed = namePart.trim()
  if (!trimmed) return true
  return !/[A-Z0-9]/.test(trimmed)
}

function isRepeatedLetterMash(namePart: string): boolean {
  return /^([A-Z])\1{2,}$/.test(namePart.replace(/\s+/g, ''))
}

function hasLeaveMarker(text: string): boolean {
  return text.includes('IZIN') || /\bIZINN?\b/.test(text) || /\bIZN\b/.test(text)
}

function hasClosedMarker(text: string): boolean {
  return text.includes('KAPALI') || text.includes('BEBEK')
}

function hasActivityMarker(text: string): boolean {
  return ACTIVITY_MARKERS.some((marker) => text.includes(marker))
}

function detectNonPatientBlockReason(namePart: string, notePart: string): string | null {
  if (isPlaceholderName(namePart) || isRepeatedLetterMash(namePart)) return 'KAPALI'
  if (hasLeaveMarker(namePart) || hasLeaveMarker(notePart)) return 'İZİN'
  if (hasClosedMarker(namePart) || hasClosedMarker(notePart)) return 'KAPALI'
  if (namePart.includes('ETKILESIM') || notePart.includes('ETKILESIM')) return 'ETKİLEŞİM'
  if (hasActivityMarker(namePart) || (hasActivityMarker(notePart) && detectTestType(notePart) === null)) {
    return namePart.includes('DERS') || notePart.includes('DERS') ? 'DERS' : 'KAPALI'
  }
  return null
}

const FALLBACK_MARKERS = ['ALAMAZSA', 'YAPILMAZSA', 'YAPILAMAZSA', 'TAMAMLANMAZSA', 'SAGLANAMAZSA']

function primaryNoteText(normalized: string): string {
  let cut = normalized.length
  for (const marker of FALLBACK_MARKERS) {
    const index = normalized.indexOf(marker)
    if (index >= 0 && index < cut) cut = index
  }
  return normalized.slice(0, cut).trim()
}

function isWiscIv(normalized: string, compact: string): boolean {
  return (
    compact.includes('WISC4') ||
    compact.includes('WISCIV') ||
    /WISC\s*IV/.test(normalized) ||
    /WISC\s*4/.test(normalized)
  )
}

function isWiscR(normalized: string, compact: string): boolean {
  if (isWiscIv(normalized, compact)) return false
  return (
    compact.includes('WISCR') ||
    compact.includes('WSKR') ||
    compact.includes('WISCAR') ||
    compact.includes('VISCAR') ||
    compact.includes('WISCAN') ||
    /WISC\s*R/.test(normalized) ||
    /WISC\s*AR/.test(normalized) ||
    /VISC\s*AR/.test(normalized) ||
    /WISC\s*AN/.test(normalized)
  )
}

function isStanfordBinet(normalized: string, compact: string): boolean {
  return (
    compact.includes('STANFORD') ||
    compact.includes('STANFORT') ||
    compact.includes('STANFOARD') ||
    compact.includes('STANFOARAD') ||
    compact.includes('STANDFOARD') ||
    compact.includes('SANFOARD') ||
    compact.includes('SATNFOARD') ||
    compact.includes('STANFOR') ||
    compact.includes('STANFAORD') ||
    /\bBINET\b/.test(normalized) ||
    /\bBINT\b/.test(normalized)
  )
}

export function detectTestType(text: string): StoredTestType | null {
  const normalizedFull = normalizeTr(text).replace(/[^A-Z0-9]+/g, ' ')
  const normalized = primaryNoteText(normalizedFull)
  const compact = normalized.replace(/\s+/g, '')
  if (isWiscIv(normalized, compact)) return 'WISC-IV'
  if (isWiscR(normalized, compact)) return 'WISC-R'
  if (isStanfordBinet(normalized, compact)) return 'Stanford-Binet'
  if (normalized.includes('AGTE')) return 'AGTE'
  if (/\bCPT\b/.test(normalized) || compact.includes('CPT')) return 'CPT'
  return null
}

function clipReason(reason: string): string {
  return reason.slice(0, 32)
}

export function extractSlotNote(line: string): string | null {
  const match = /\bOtomasyon\b/i.exec(line)
  if (!match || match.index === undefined) return null
  const collapsed = line.slice(match.index + match[0].length).replace(/\s+/g, ' ').trim()
  if (!collapsed) return null
  return collapsed.slice(0, 200)
}

export function parseEnlilRow(
  line: string,
  psychologist: PsychologistId,
): ParsedSlot | null {
  const trimmed = line.trim()
  const dateMatch = trimmed.match(/^(\d{2}\.\d{2}\.\d{4})(?:\s+0)?\b/)
  if (!dateMatch) return null

  const slotDate = parseTrDate(dateMatch[1])
  if (!slotDate) return null

  const rest = trimmed.slice(dateMatch[0].length).trim()
  const timeMatch = rest.match(/^(\d{1,2}:\d{2})\b/)
  if (!timeMatch) return null
  const slotTime = normalizeTime(timeMatch[1])
  if (!slotTime) return null

  const normalized = normalizeTr(trimmed)
  const { beforeOtomasyon, afterOtomasyon } = splitOnOtomasyon(contentAfterSlot(normalized))
  const hasFileNo = FILE_NO_RE.test(beforeOtomasyon)
  const hasGender = GENDER_RE.test(beforeOtomasyon)
  const isRealPatient = hasFileNo || hasGender
  const namePart = beforeOtomasyon.trim()
  const notePart = afterOtomasyon.trim()
  const blockReason = isRealPatient ? null : detectNonPatientBlockReason(namePart, notePart)
  const status: SlotStatus = blockReason ? 'blocked' : 'booked'
  const inferred = isRealPatient
    ? detectTestType(afterOtomasyon || beforeOtomasyon)
    : detectTestType(notePart || namePart)
  const testType = status === 'blocked' ? null : inferred ?? defaultTestForSlot(psychologist, slotTime)

  return {
    slot_date: slotDate,
    slot_time: slotTime,
    status,
    test_type: testType,
    group_id: null,
    block_reason: blockReason ? clipReason(blockReason) : null,
    note: extractSlotNote(trimmed),
  }
}

export function parseEnlilLines(lines: string[], psychologistHint?: PsychologistId | null): ParsedPdf {
  let psychologist = psychologistHint ?? null
  for (const line of lines) {
    const detected = detectPsychologist(line)
    if (detected) {
      psychologist = detected
      break
    }
  }
  if (!psychologist) {
    throw new Error('PDF içinden psikolog adı okunamadı.')
  }

  const slots: ParsedSlot[] = []
  const seen = new Set<string>()
  for (const line of lines) {
    const parsed = parseEnlilRow(line, psychologist)
    if (!parsed) continue
    const key = `${parsed.slot_date}|${parsed.slot_time}`
    if (seen.has(key)) continue
    seen.add(key)
    slots.push(parsed)
  }

  if (slots.length === 0) {
    throw new Error('PDF içinde randevu satırı bulunamadı.')
  }

  const paired = pairGroupIds(slots, psychologist)
  const dates = paired.map((slot) => slot.slot_date).sort()
  return {
    psychologist,
    date_from: dates[0],
    date_to: dates[dates.length - 1],
    slots: paired,
    booked_count: paired.filter((slot) => slot.status === 'booked').length,
    blocked_count: paired.filter((slot) => slot.status === 'blocked').length,
  }
}

export function parsePdfItems(items: PdfTextItem[], psychologistHint?: PsychologistId | null): ParsedPdf {
  return parseEnlilLines(groupTextItems(items), psychologistHint)
}

export function assertNoPii(payload: unknown): void {
  const json = JSON.stringify(payload).toLowerCase()
  for (const key of PII_KEYS) {
    if (json.includes(`"${key.toLowerCase()}"`)) {
      throw new Error('Ayrıştırıcı çıktısında kişisel alan bulundu.')
    }
  }
}

function isTwoSlotPdfTest(
  psychologist: PsychologistId,
  testType: StoredTestType | null,
): testType is Extract<TestType, 'WISC-R' | 'Stanford-Binet' | 'WISC-IV'> {
  if (psychologist === 'gulcin') {
    return testType === 'WISC-R' || testType === 'Stanford-Binet'
  }
  return testType === 'WISC-IV'
}

function nextPairedSlotTime(
  psychologist: PsychologistId,
  date: string,
  time: string,
  testType: Extract<TestType, 'WISC-R' | 'Stanford-Binet' | 'WISC-IV'>,
): string | null {
  if (psychologist === 'gulcin') {
    const times = bookingTimes(psychologist, date, time, testType)
    return times && times.length === 2 ? times[1] : null
  }
  const pair = consecutivePair(psychologist, date, time)
  return pair ? pair[1] : null
}

function slotLookupKey(date: string, time: string): string {
  return `${date}|${time}`
}

function reuseOrCreateGroupId(first: string | null, second: string | null): string {
  return first ?? second ?? crypto.randomUUID()
}

export function pairGroupIds(slots: ParsedSlot[], psychologist: PsychologistId): ParsedSlot[] {
  const result: ParsedSlot[] = slots.map((slot) => ({
    ...slot,
    group_id: slot.group_id ?? null,
  }))
  const byKey = new Map<string, ParsedSlot>()
  for (const slot of result) {
    byKey.set(slotLookupKey(slot.slot_date, slot.slot_time), slot)
  }

  const dates = [...new Set(result.map((slot) => slot.slot_date))].sort()
  for (const date of dates) {
    const consumed = new Set<string>()
    const booked = result
      .filter((slot) => slot.slot_date === date && slot.status === 'booked')
      .sort((a, b) => a.slot_time.localeCompare(b.slot_time))

    for (const current of booked) {
      if (consumed.has(current.slot_time)) continue
      if (!isTwoSlotPdfTest(psychologist, current.test_type)) continue

      const nextTime = nextPairedSlotTime(
        psychologist,
        date,
        current.slot_time,
        current.test_type,
      )
      if (!nextTime) continue

      const next = byKey.get(slotLookupKey(date, nextTime))
      if (!next) {
        const group = current.group_id ?? crypto.randomUUID()
        current.group_id = group
        const created: ParsedSlot = {
          slot_date: date,
          slot_time: nextTime,
          status: 'booked',
          test_type: current.test_type,
          group_id: group,
          block_reason: null,
          note: current.note,
        }
        result.push(created)
        byKey.set(slotLookupKey(date, nextTime), created)
        consumed.add(nextTime)
        continue
      }

      if (next.status === 'booked' && next.test_type === current.test_type) {
        const group = reuseOrCreateGroupId(current.group_id, next.group_id)
        current.group_id = group
        next.group_id = group
        consumed.add(next.slot_time)
      }
    }
  }

  return result.sort((a, b) =>
    a.slot_date === b.slot_date ? a.slot_time.localeCompare(b.slot_time) : a.slot_date.localeCompare(b.slot_date),
  )
}
