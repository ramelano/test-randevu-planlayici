import { formatTimestampTr } from '../lib/dates'
import { loadByPsychologist } from '../lib/fairness'
import type { PsychologistId, SlotRecord, UploadRecord } from '../lib/types'
import { PSYCHOLOGIST_SHORT } from '../lib/types'
import { latestUploadByPsychologist } from '../lib/api'

const ORDER: PsychologistId[] = ['meryem', 'kubra', 'evrim', 'gulcin']

export function FairnessBar({
  slots,
  uploads,
  today,
}: {
  slots: SlotRecord[]
  uploads: UploadRecord[]
  today: string
}) {
  const loads = loadByPsychologist(slots, today)
  const latest = latestUploadByPsychologist(uploads)

  return (
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {ORDER.map((id) => (
        <article key={id} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="flex items-baseline justify-between">
            <h3 className="font-medium text-slate-800">{PSYCHOLOGIST_SHORT[id]}</h3>
            <span className="text-xs text-slate-500">
              {id === 'gulcin' ? 'bilgi' : 'adalet havuzu'}
            </span>
          </div>
          <p className="mt-1 text-2xl font-semibold text-teal-800">{loads[id]}</p>
          <p className="text-xs text-slate-500">aktif test (30 gün + gelecek)</p>
          <p className="mt-2 text-xs text-slate-500">Son PDF: {formatTimestampTr(latest[id])}</p>
        </article>
      ))}
    </section>
  )
}
