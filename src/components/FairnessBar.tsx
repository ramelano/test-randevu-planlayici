import { useEffect, useId, useRef, useState } from 'react'
import { formatTimestampTr } from '../lib/dates'
import {
  FAIRNESS_TEST_TYPE_LABELS,
  FAIRNESS_TEST_TYPES,
  nonZeroFairnessTypes,
  statsByPsychologist,
  type FairnessStats,
  type FairnessTestType,
} from '../lib/fairness'
import type { PsychologistId, SlotRecord, UploadRecord } from '../lib/types'
import { PSYCHOLOGIST_SHORT } from '../lib/types'
import { latestUploadByPsychologist } from '../lib/api'

const ORDER: PsychologistId[] = ['meryem', 'kubra', 'evrim', 'gulcin']

function tooltipAlignClass(index: number): string {
  if (index === 0) return 'left-0'
  if (index === ORDER.length - 1) return 'right-0 left-auto'
  return 'left-0 sm:right-0 sm:left-auto xl:left-0 xl:right-auto'
}

function BreakdownList({ stats }: { stats: FairnessStats }) {
  const types = nonZeroFairnessTypes(stats.byType)

  if (stats.total === 0) {
    return <p className="text-sm text-slate-200">Kayıt yok</p>
  }

  return (
    <ul className="space-y-1">
      {types.map((type) => (
        <li key={type} className="flex items-center justify-between gap-4 text-sm">
          <span>{FAIRNESS_TEST_TYPE_LABELS[type]}</span>
          <span className="font-semibold tabular-nums">{stats.byType[type]}</span>
        </li>
      ))}
    </ul>
  )
}

function BreakdownChips({ stats }: { stats: FairnessStats }) {
  const types = nonZeroFairnessTypes(stats.byType)

  if (stats.total === 0) {
    return <p className="text-sm text-slate-600">Kayıt yok</p>
  }

  return (
    <ul className="flex flex-wrap gap-2">
      {types.map((type) => (
        <li
          key={type}
          className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-900"
        >
          <span>{FAIRNESS_TEST_TYPE_LABELS[type]}</span>
          <span className="tabular-nums">{stats.byType[type]}</span>
        </li>
      ))}
    </ul>
  )
}

function maxCount(
  stats: Record<PsychologistId, FairnessStats>,
  type: FairnessTestType | 'total',
): number {
  return Math.max(
    ...ORDER.map((id) => (type === 'total' ? stats[id].total : stats[id].byType[type])),
  )
}

function CountCell({ value, max }: { value: number; max: number }) {
  const width = max > 0 ? Math.round((value / max) * 100) : 0
  const highlight = max > 0 && value === max && value > 0
  return (
    <div className="min-w-[4.5rem]">
      <p className={`text-sm tabular-nums ${highlight ? 'font-semibold text-teal-900' : 'text-slate-800'}`}>
        {value}
      </p>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div
          className={`h-full rounded-full ${highlight ? 'bg-teal-600' : 'bg-teal-300'}`}
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  )
}

function ComparisonPanel({
  stats,
  onClose,
}: {
  stats: Record<PsychologistId, FairnessStats>
  onClose: () => void
}) {
  return (
    <div className="rounded-xl border border-teal-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-medium text-slate-900">Karşılaştırma</h3>
          <p className="text-xs text-slate-500">Aktif testler, son 30 gün + gelecek</p>
        </div>
        <button type="button" className="btn btn-secondary px-3 py-1.5" onClick={onClose}>
          Kapat
        </button>
      </div>

      <div className="mt-3 hidden overflow-x-auto md:block">
        <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-500">
              <th className="py-2 pr-3 font-medium">Test</th>
              {ORDER.map((id) => (
                <th key={id} className="px-2 py-2 font-medium">
                  {PSYCHOLOGIST_SHORT[id]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FAIRNESS_TEST_TYPES.map((type) => {
              const max = maxCount(stats, type)
              return (
                <tr key={type} className="border-b border-slate-100">
                  <th className="py-2 pr-3 font-medium text-slate-700">
                    {FAIRNESS_TEST_TYPE_LABELS[type]}
                  </th>
                  {ORDER.map((id) => (
                    <td key={id} className="px-2 py-2">
                      <CountCell value={stats[id].byType[type]} max={max} />
                    </td>
                  ))}
                </tr>
              )
            })}
            <tr>
              <th className="py-2 pr-3 font-semibold text-slate-900">Toplam</th>
              {ORDER.map((id) => (
                <td key={id} className="px-2 py-2">
                  <CountCell value={stats[id].total} max={maxCount(stats, 'total')} />
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      <div className="mt-3 grid gap-3 md:hidden">
        {ORDER.map((id) => (
          <article key={id} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="font-medium text-slate-800">{PSYCHOLOGIST_SHORT[id]}</h4>
              <p className="text-sm font-semibold text-teal-800">{stats[id].total} test</p>
            </div>
            <ul className="mt-2 space-y-1.5">
              {FAIRNESS_TEST_TYPES.map((type) => (
                <li key={type} className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-slate-600">{FAIRNESS_TEST_TYPE_LABELS[type]}</span>
                  <CountCell value={stats[id].byType[type]} max={maxCount(stats, type)} />
                </li>
              ))}
              <li className="flex items-center justify-between gap-3 border-t border-slate-200 pt-1.5 text-sm font-semibold">
                <span>Toplam</span>
                <CountCell value={stats[id].total} max={maxCount(stats, 'total')} />
              </li>
            </ul>
          </article>
        ))}
      </div>
    </div>
  )
}

export function FairnessBar({
  slots,
  uploads,
  today,
}: {
  slots: SlotRecord[]
  uploads: UploadRecord[]
  today: string
}) {
  const stats = statsByPsychologist(slots, today)
  const latest = latestUploadByPsychologist(uploads)
  const [openId, setOpenId] = useState<PsychologistId | null>(null)
  const [compareOpen, setCompareOpen] = useState(false)
  const rootRef = useRef<HTMLElement>(null)
  const panelId = useId()
  const compareId = useId()

  useEffect(() => {
    if (!openId && !compareOpen) return

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenId(null)
        setCompareOpen(false)
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur()
        }
      }
    }

    function onPointerDown(event: PointerEvent) {
      const target = event.target
      if (!(target instanceof Node)) return
      if (!rootRef.current?.contains(target)) {
        setOpenId(null)
        setCompareOpen(false)
      }
    }

    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [openId, compareOpen])

  useEffect(() => {
    if (!openId) return
    document.getElementById(`${panelId}-${openId}`)?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    })
  }, [openId, panelId])

  function toggle(id: PsychologistId) {
    setOpenId((current) => (current === id ? null : id))
  }

  return (
    <section ref={rootRef} aria-label="Adalet sayacı" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Adalet sayacı</h2>
          <p className="text-xs text-slate-500">Psikoloğa dokunun veya üzerine gelin; test dağılımı açılır.</p>
        </div>
        <button
          type="button"
          className={`btn ${compareOpen ? 'btn-primary' : 'btn-secondary'} px-3 py-1.5`}
          aria-expanded={compareOpen}
          aria-controls={compareId}
          onClick={() => setCompareOpen((current) => !current)}
        >
          Karşılaştır
        </button>
      </div>

      {compareOpen ? (
        <div id={compareId}>
          <ComparisonPanel stats={stats} onClose={() => setCompareOpen(false)} />
        </div>
      ) : (
        <div id={compareId} hidden />
      )}

      <div className="grid gap-3 overflow-visible sm:grid-cols-2 xl:grid-cols-4">
        {ORDER.map((id, index) => {
          const item = stats[id]
          const expanded = openId === id
          return (
            <div key={id} className="group relative overflow-visible">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={`${panelId}-${id}`}
                onClick={() => toggle(id)}
                className={`w-full rounded-xl border bg-white px-4 py-3 text-left shadow-sm transition duration-150 ease-out hover:border-teal-400 hover:shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 focus-visible:ring-offset-2 ${
                  expanded ? 'border-teal-600 ring-2 ring-teal-100' : 'border-slate-200'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-medium text-slate-800">{PSYCHOLOGIST_SHORT[id]}</h3>
                  <span className="text-xs text-slate-500">
                    {id === 'gulcin' ? 'bilgi' : 'adalet havuzu'}
                  </span>
                </div>
                <p className="mt-1 text-2xl font-semibold text-teal-800">{item.total}</p>
                <p className="text-xs text-slate-500">aktif test (30 gün + gelecek)</p>
                <p className="mt-2 text-xs text-slate-500">Son PDF: {formatTimestampTr(latest[id])}</p>
                <p className="mt-2 text-[11px] font-medium text-teal-700">
                  Dağılım
                  <span aria-hidden="true" className="ml-1">
                    {expanded ? '▴' : '▾'}
                  </span>
                </p>
              </button>

              {expanded ? (
                <div
                  id={`${panelId}-${id}`}
                  className="mt-2 rounded-xl border border-teal-200 bg-white px-3 py-2.5 shadow-sm"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium text-slate-800">{PSYCHOLOGIST_SHORT[id]}</p>
                    <p className="text-sm font-semibold text-teal-800">{item.total} aktif test</p>
                  </div>
                  <div className="mt-2">
                    <BreakdownChips stats={item} />
                  </div>
                </div>
              ) : null}

              <div
                role="tooltip"
                className={`pointer-events-none absolute top-full z-30 mt-2 hidden w-56 max-w-[calc(100vw-2rem)] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-white shadow-lg ${tooltipAlignClass(index)} ${
                  expanded
                    ? ''
                    : '[@media(hover:hover)_and_(pointer:fine)]:group-hover:block [@media(hover:hover)_and_(pointer:fine)]:group-focus-within:block'
                }`}
              >
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-teal-200">
                  {PSYCHOLOGIST_SHORT[id]} · {item.total} test
                </p>
                <BreakdownList stats={item} />
                {item.total > 0 ? (
                  <p className="mt-2 flex items-center justify-between border-t border-slate-700 pt-2 text-sm font-semibold">
                    <span>Toplam</span>
                    <span className="tabular-nums">{item.total}</span>
                  </p>
                ) : null}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
