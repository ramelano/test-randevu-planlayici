export const PSYCHOLOGISTS = ['gulcin', 'meryem', 'kubra', 'evrim'] as const
export type PsychologistId = (typeof PSYCHOLOGISTS)[number]

export const SLOT_TEST_TYPES = ['WISC-R', 'Stanford-Binet', 'AGTE', 'CPT', 'WISC-IV'] as const
export type SlotTestType = (typeof SLOT_TEST_TYPES)[number]

export const TEST_TYPES = [...SLOT_TEST_TYPES, 'WISC-R + CPT'] as const
export type TestType = (typeof TEST_TYPES)[number]
export type StoredTestType = SlotTestType | 'OTHER'

export const DOCTOR_RULES = ['assistant', 'omer_necati', 'fatma_hursit'] as const
export type DoctorRule = (typeof DOCTOR_RULES)[number]

export const COMBO_TEST_TYPE = 'WISC-R + CPT' as const
export type ComboTestType = typeof COMBO_TEST_TYPE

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
  note: string | null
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
  group_id: string | null
  block_reason: string | null
  note: string | null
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

export type ComboBooking = {
  wiscPsychologist: PsychologistId
  wiscTime: string
  cptTime: string
  gapMinutes: number
  wiscFirst: boolean
}

export type CandidateBooking = {
  psychologist: PsychologistId
  date: string
  times: string[]
  testType: TestType
  combo?: ComboBooking
}

export type RankedBooking = CandidateBooking & {
  load: number
  rationale: string
  secondaryPriority: boolean
}

export type RecommendationDayGroup = {
  date: string
  items: RankedBooking[]
}

export type SearchOptions = {
  testType: TestType
  startDate: string
  doctorRule: DoctorRule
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
  'WISC-R + CPT': 90,
}

export const WISC_R_CPT_POOL: PsychologistId[] = ['meryem', 'kubra', 'evrim']
export const TEAM_WISC_R_SLOTS = ['08:30', '10:00', '13:15', '14:15'] as const

export const FAIRNESS_POOL: PsychologistId[] = ['meryem', 'kubra', 'evrim']
