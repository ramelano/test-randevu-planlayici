import { addDaysIso } from './dates'
import type { PsychologistId, SlotRecord, StoredTestType } from './types'
import { SLOT_TEST_TYPES } from './types'

export const FAIRNESS_TEST_TYPES = [...SLOT_TEST_TYPES, 'OTHER'] as const
export type FairnessTestType = (typeof FAIRNESS_TEST_TYPES)[number]

export type FairnessBreakdown = Record<FairnessTestType, number>

export type FairnessStats = {
  total: number
  byType: FairnessBreakdown
}

export const FAIRNESS_TEST_TYPE_LABELS: Record<FairnessTestType, string> = {
  'WISC-R': 'WISC-R',
  'Stanford-Binet': 'Stanford-Binet',
  AGTE: 'AGTE',
  CPT: 'CPT',
  'WISC-IV': 'WISC-IV',
  OTHER: 'Diğer',
}

export function loadWindowStart(today: string): string {
  return addDaysIso(today, -30)
}

export function emptyFairnessBreakdown(): FairnessBreakdown {
  return {
    'WISC-R': 0,
    'Stanford-Binet': 0,
    AGTE: 0,
    CPT: 0,
    'WISC-IV': 0,
    OTHER: 0,
  }
}

export function emptyFairnessStats(): FairnessStats {
  return { total: 0, byType: emptyFairnessBreakdown() }
}

export function fairnessTestType(testType: StoredTestType | null): FairnessTestType {
  if (testType && (FAIRNESS_TEST_TYPES as readonly string[]).includes(testType)) {
    return testType
  }
  return 'OTHER'
}

export function sumFairnessBreakdown(byType: FairnessBreakdown): number {
  return FAIRNESS_TEST_TYPES.reduce((sum, type) => sum + byType[type], 0)
}

export function statsForPsychologist(
  slots: SlotRecord[],
  psychologist: PsychologistId,
  today: string,
): FairnessStats {
  const from = loadWindowStart(today)
  const seenGroups = new Set<string>()
  const stats = emptyFairnessStats()

  for (const slot of slots) {
    if (slot.psychologist !== psychologist) continue
    if (slot.status !== 'booked') continue
    if (slot.slot_date < from) continue

    if (slot.group_id) {
      const groupKey = `${slot.psychologist}|${slot.group_id}`
      if (seenGroups.has(groupKey)) continue
      seenGroups.add(groupKey)
    }

    const type = fairnessTestType(slot.test_type)
    stats.byType[type] += 1
    stats.total += 1
  }

  return stats
}

export function countActiveTests(
  slots: SlotRecord[],
  psychologist: PsychologistId,
  today: string,
): number {
  return statsForPsychologist(slots, psychologist, today).total
}

export function statsByPsychologist(
  slots: SlotRecord[],
  today: string,
): Record<PsychologistId, FairnessStats> {
  return {
    gulcin: statsForPsychologist(slots, 'gulcin', today),
    meryem: statsForPsychologist(slots, 'meryem', today),
    kubra: statsForPsychologist(slots, 'kubra', today),
    evrim: statsForPsychologist(slots, 'evrim', today),
  }
}

export function loadByPsychologist(
  slots: SlotRecord[],
  today: string,
): Record<PsychologistId, number> {
  const stats = statsByPsychologist(slots, today)
  return {
    gulcin: stats.gulcin.total,
    meryem: stats.meryem.total,
    kubra: stats.kubra.total,
    evrim: stats.evrim.total,
  }
}

export function nonZeroFairnessTypes(byType: FairnessBreakdown): FairnessTestType[] {
  return FAIRNESS_TEST_TYPES.filter((type) => byType[type] > 0)
}
