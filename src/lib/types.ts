export const PSYCHOLOGISTS = ['gulcin', 'meryem', 'kubra', 'evrim'] as const
export type PsychologistId = (typeof PSYCHOLOGISTS)[number]

export const TEST_TYPES = ['WISC-R', 'Stanford-Binet', 'AGTE', 'CPT', 'WISC-IV'] as const
export type TestType = (typeof TEST_TYPES)[number]
export type StoredTestType = TestType | 'OTHER'

export type SlotStatus = 'booked' | 'blocked'
export type SlotSource = 'pdf' | 'manual'

export type SlotRecord = {
  id?: string
  psychologist: PsychologistId
  slot_date: string
  slot_time: string
  status: SlotStatus
  test_type: StoredTestType | null
  group_id: string | null
  block_reason: string | null
  source: SlotSource
  updated_at?: string
}

export type UploadRecord = {
  id?: string
  psychologist: PsychologistId
  date_from: string
  date_to: string
  booked_count: number
  blocked_count: number
  uploaded_at: string
}

export type ParsedSlot = {
  slot_date: string
  slot_time: string
  status: SlotStatus
  test_type: StoredTestType | null
  block_reason: string | null
}

export type ParsedPdf = {
  psychologist: PsychologistId
  date_from: string
  date_to: string
  slots: ParsedSlot[]
  booked_count: number
  blocked_count: number
}

export type PdfTextItem = {
  str: string
  x: number
  y: number
}

export type CandidateBooking = {
  psychologist: PsychologistId
  date: string
  times: string[]
  testType: TestType
}

export type RankedBooking = CandidateBooking & {
  load: number
  rationale: string
}

export type SearchOptions = {
  testType: TestType
  startDate: string
  facultyPatient: boolean
  psychologistFilter: PsychologistId | 'all'
  today: string
  horizonDays?: number
}

export const PSYCHOLOGIST_LABELS: Record<PsychologistId, string> = {
  gulcin: 'Psk. Gülçin Naltekin',
  meryem: 'Psk. Meryem Sunay',
  kubra: 'Psk. Kübra Arslan Tedikoğlu',
  evrim: 'Psk. Evrim Ünel',
}

export const PSYCHOLOGIST_SHORT: Record<PsychologistId, string> = {
  gulcin: 'Gülçin',
  meryem: 'Meryem',
  kubra: 'Kübra',
  evrim: 'Evrim',
}

export const TEST_DURATIONS: Record<TestType, number> = {
  'WISC-R': 60,
  'Stanford-Binet': 60,
  AGTE: 30,
  CPT: 30,
  'WISC-IV': 120,
}

export const FAIRNESS_POOL: PsychologistId[] = ['meryem', 'kubra', 'evrim']
