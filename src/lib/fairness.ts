import { addDaysIso } from './dates'
import type { PsychologistId, SlotRecord } from './types'

export function loadWindowStart(today: string): string {
  return addDaysIso(today, -30)
}

export function countActiveTests(
  slots: SlotRecord[],
  psychologist: PsychologistId,
  today: string,
): number {
  const from = loadWindowStart(today)
  const seenGroups = new Set<string>()
  let count = 0

  for (const slot of slots) {
    if (slot.psychologist !== psychologist) continue
    if (slot.status !== 'booked') continue
    if (slot.slot_date < from) continue

    if (slot.group_id) {
      const groupKey = `${slot.psychologist}|${slot.group_id}`
      if (seenGroups.has(groupKey)) continue
      seenGroups.add(groupKey)
    }
    count += 1
  }

  return count
}

export function loadByPsychologist(
  slots: SlotRecord[],
  today: string,
): Record<PsychologistId, number> {
  return {
    gulcin: countActiveTests(slots, 'gulcin', today),
    meryem: countActiveTests(slots, 'meryem', today),
    kubra: countActiveTests(slots, 'kubra', today),
    evrim: countActiveTests(slots, 'evrim', today),
  }
}
