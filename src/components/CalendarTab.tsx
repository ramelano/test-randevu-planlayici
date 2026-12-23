import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { blockSlots, bookSlots, cancelBooking, clearSlot, updateSlotDetails } from '../lib/api'
import {
  pairedSlotRole,
  recurringClosedLabel,
  recurringHalfDayNote,
  slotMatchesFilter,
  summarizeVisibleWeek,
  type CalendarSlotFilter,
} from '../lib/calendarView'
import { formatErrorMessage } from '../lib/errors'
import {
  addDaysIso,
  formatTurkishDayMonth,
  formatTurkishShort,
  formatTurkishWeekRange,
  formatTurkishWeekday,
  isWeekend,
  minStartDate,
  mondayOfWeek,
  todayIso,
} from '../lib/dates'
import {
  FAIRNESS_TEST_TYPE_LABELS,
  FAIRNESS_TEST_TYPES,
  fairnessTestType,
  nonZeroFairnessTypes,
} from '../lib/fairness'
import {
  bookingTimes,
  buildOccupancy,
  eligibleTestLabel,
  eligibleTestsForSlot,
  eligibleTestsSummary,
  halfDaySlots,
  occupancyKey,
  pairedGroupSlots,
  slotsForPsychologist,
  type EligibleSlotTest,
} from '../lib/schedule'
import type { PsychologistId, SlotRecord, StoredTestType, TestType } from '../lib/types'
import { PSYCHOLOGIST_LABELS, PSYCHOLOGIST_SHORT } from '../lib/types'

const CALENDAR_ORDER: PsychologistId[] = ['meryem', 'kubra', 'evrim', 'gulcin']

const EDITABLE_TEST_TYPES: StoredTestType[] = [
  'WISC-R',
  'Stanford-Binet',
  'AGTE',
  'CPT',
  'WISC-IV',
  'OTHER',
]

const FILTERS: Array<[CalendarSlotFilter, string]> = [
  ['all', 'Tümü'],
  ['free', 'Sadece Boş'],
  ['booked', 'Sadece Dolu'],
  ['blocked', 'Kapalı'],
]

type ModalState =
  | { kind: 'free'; psychologist: PsychologistId; date: string; time: string }
  | { kind: 'booked'; slot: SlotRecord }
  | { kind: 'blocked'; slot: SlotRecord }
  | null

function slotNote(record: SlotRecord | undefined): string | null {
  const note = record?.note?.trim()
  return note ? note : null
}

function bookedSlotClass(record: SlotRecord): string {
  switch (fairnessTestType(record.test_type)) {
    case 'WISC-R':
      return 'slot-wiscr'
    case 'Stanford-Binet':
      return 'slot-stanford'
    case 'AGTE':
      return 'slot-agte'
    case 'CPT':
      return 'slot-cpt'
    case 'WISC-IV':
      return 'slot-wisciv'
    default:
      return 'slot-other'
  }
}

function tooltipAlignClass(dayIndex: number): string {
  return dayIndex >= 3 ? 'right-0 left-auto' : 'left-0'
}

function NoteTooltip({ note }: { note: string }) {
  return (
    <span className="pointer-events-none absolute left-0 top-full z-50 mt-1 hidden max-w-xs whitespace-normal break-words rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lg group-hover:block group-focus-visible:block">
      {note}
    </span>
  )
}

function EligibleTestsTooltip({
  tests,
  dayIndex,
}: {
  tests: EligibleSlotTest[]
  dayIndex: number
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [above, setAbove] = useState(false)

  useLayoutEffect(() => {
    const tooltip = ref.current
    const slot = tooltip?.parentElement
    if (!tooltip || !slot) return
    const tooltipEl = tooltip
    const slotEl = slot

    function place() {
      const slotRect = slotEl.getBoundingClientRect()
      const estimatedHeight = tooltipEl.offsetHeight || 52 + Math.max(tests.length, 1) * 24
      const spaceBelow = window.innerHeight - slotRect.bottom
      const spaceAbove = slotRect.top
      setAbove(spaceBelow < estimatedHeight + 8 && spaceAbove > estimatedHeight + 8)
    }

    slotEl.addEventListener('mouseenter', place)
    slotEl.addEventListener('focus', place)
    window.addEventListener('scroll', place, true)
    window.addEventListener('resize', place)
    return () => {
      slotEl.removeEventListener('mouseenter', place)
      slotEl.removeEventListener('focus', place)
      window.removeEventListener('scroll', place, true)
      window.removeEventListener('resize', place)
    }
  }, [tests.length])

  return (
    <span
      ref={ref}
      role="tooltip"
      className={`pointer-events-none absolute z-50 hidden w-56 max-w-[min(16rem,calc(100vw-2rem))] rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-left text-white shadow-lg ${
        above ? 'bottom-full mb-1' : 'top-full mt-1'
      } ${tooltipAlignClass(dayIndex)} [@media(hover:hover)_and_(pointer:fine)]:group-hover:block [@media(hover:hover)_and_(pointer:fine)]:group-focus-visible:block`}
    >
      <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-teal-200">
        Verilebilecek testler
      </span>
      {tests.length === 0 ? (
        <span className="block text-sm text-slate-200">Bu saatte verilebilecek test yok</span>
      ) : (
        <ul className="space-y-1">
          {tests.map((item) => (
            <li key={item.testType} className="flex items-center justify-between gap-3 text-sm">
              <span>{item.testType}</span>
              {item.slotCount > 1 ? (
                <span className="rounded-full bg-slate-700 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-teal-100">
                  {item.slotCount} slot
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </span>
  )
}

function EligibleTestsList({ tests }: { tests: EligibleSlotTest[] }) {
  if (tests.length === 0) {
    return <p className="mt-2 text-sm text-slate-500">Bu slota verilebilecek test yok.</p>
  }

  return (
    <ul className="mt-2 space-y-1.5">
      {tests.map((item) => (
        <li
          key={item.testType}
          className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-sm font-medium text-emerald-950"
        >
          <span>{item.testType}</span>
          {item.slotCount > 1 ? (
            <span className="rounded-full bg-white px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
              {item.slotCount} slot
            </span>
          ) : (
            <span className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">1 slot</span>
          )}
        </li>
      ))}
    </ul>
  )
}

function TestTypeBadge({ testType }: { testType: SlotRecord['test_type'] }) {
  const type = fairnessTestType(testType)
  return (
    <span className="rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide">
      {FAIRNESS_TEST_TYPE_LABELS[type]}
    </span>
  )
}

export function CalendarTab({
  slots,
  onChanged,
}: {
  slots: SlotRecord[]
  onChanged: () => Promise<void>
}) {
  const today = todayIso()
  const [weekStart, setWeekStart] = useState(mondayOfWeek(today))
  const [psychologist, setPsychologist] = useState<PsychologistId | 'all'>('all')
  const [filter, setFilter] = useState<CalendarSlotFilter>('all')
  const [modal, setModal] = useState<ModalState>(null)
  const [reason, setReason] = useState('İZİN')
  const [scope, setScope] = useState<'slot' | 'morning' | 'afternoon' | 'day'>('slot')
  const [bookNote, setBookNote] = useState('')
  const [editNote, setEditNote] = useState('')
  const [editTestType, setEditTestType] = useState<StoredTestType>('OTHER')
  const [editBlockReason, setEditBlockReason] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const occupancy = useMemo(() => buildOccupancy(slots), [slots])
  const days = [0, 1, 2, 3, 4].map((offset) => addDaysIso(weekStart, offset))
  const visible = psychologist === 'all' ? CALENDAR_ORDER : [psychologist]
  const summary = useMemo(
    () => summarizeVisibleWeek(occupancy, visible, days),
    [occupancy, visible, days],
  )
  const summaryTypes = nonZeroFairnessTypes(summary.byType)

  async function refresh(text: string) {
    await onChanged()
    setModal(null)
    setError('')
    setMessage(text)
  }

  async function runAction(action: () => Promise<void>, success: string, fallback: string) {
    setError('')
    try {
      await action()
      await refresh(success)
    } catch (caught) {
      setMessage('')
      setError(formatErrorMessage(caught, fallback))
    }
  }

  function openFree(psychologistId: PsychologistId, date: string, time: string) {
    setBookNote('')
    setReason('İZİN')
    setScope('slot')
    setModal({ kind: 'free', psychologist: psychologistId, date, time })
  }

  function openBooked(slot: SlotRecord) {
    setEditNote(slot.note ?? '')
    setEditTestType(slot.test_type ?? 'OTHER')
    setModal({ kind: 'booked', slot })
  }

  function openBlocked(slot: SlotRecord) {
    setEditNote(slot.note ?? '')
    setEditBlockReason(slot.block_reason ?? '')
    setModal({ kind: 'blocked', slot })
  }

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => setWeekStart(addDaysIso(weekStart, -7))}>
            Önceki Hafta
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setWeekStart(mondayOfWeek(today))}>
            Bugün
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setWeekStart(addDaysIso(weekStart, 7))}>
            Sonraki Hafta
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              let date = minStartDate(today)
              while (isWeekend(date)) date = addDaysIso(date, 1)
              setWeekStart(mondayOfWeek(date))
            }}
          >
            +11g
          </button>
          <p className="ml-auto text-sm font-semibold text-slate-800">{formatTurkishWeekRange(weekStart)}</p>
        </div>

        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Psikolog seçimi">
          <button
            type="button"
            onClick={() => setPsychologist('all')}
            className={`btn-toggle ${psychologist === 'all' ? 'btn-toggle-active' : ''}`}
          >
            Tümü
          </button>
          {CALENDAR_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setPsychologist(id)}
              className={`btn-toggle ${psychologist === id ? 'btn-toggle-active' : ''}`}
            >
              {PSYCHOLOGIST_SHORT[id]}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Takvim filtresi">
          {FILTERS.map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setFilter(value)}
              className={`btn-toggle ${filter === value ? 'btn-toggle-dark-active' : ''}`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="rounded-full bg-sky-100 px-2.5 py-1 font-semibold text-sky-950">Dolu slot {summary.booked}</span>
          <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-950">Boş slot {summary.free}</span>
          <span className="rounded-full bg-amber-100 px-2.5 py-1 font-semibold text-amber-950">Kapalı slot {summary.blocked}</span>
          {summary.closedDays > 0 ? (
            <span className="rounded-full bg-slate-200 px-2.5 py-1 font-semibold text-slate-800">
              Kapalı gün {summary.closedDays}
            </span>
          ) : null}
        </div>
        {summaryTypes.length > 0 ? (
          <ul className="mt-2 flex flex-wrap gap-2">
            {summaryTypes.map((type) => (
              <li
                key={type}
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-800"
              >
                <span>{FAIRNESS_TEST_TYPE_LABELS[type]}</span>
                <span className="tabular-nums">{summary.byType[type]}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-xs text-slate-500">Bu haftada kayıtlı test yok.</p>
        )}
        <ul className="mt-3 flex flex-wrap gap-2 text-[11px] font-semibold">
          {FAIRNESS_TEST_TYPES.map((type) => (
            <li key={type} className={`rounded-md border px-2 py-0.5 ${legendClass(type)}`}>
              {FAIRNESS_TEST_TYPE_LABELS[type]}
            </li>
          ))}
          <li className="rounded-md border border-emerald-500 bg-emerald-100 px-2 py-0.5 text-emerald-950">Boş</li>
          <li className="rounded-md border border-amber-500 bg-amber-100 px-2 py-0.5 text-amber-950">Kapalı</li>
        </ul>
      </section>

      {message ? <p className="text-sm text-teal-800">{message}</p> : null}
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}

      <div className="space-y-6">
        {visible.map((id) => (
          <section key={id} className="overflow-visible rounded-2xl border border-slate-200 bg-white p-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-medium text-slate-900">{PSYCHOLOGIST_LABELS[id]}</h3>
              <p className="text-xs text-slate-500">{formatTurkishWeekRange(weekStart)}</p>
            </div>
            <div className="grid grid-cols-1 gap-3 overflow-visible sm:grid-cols-5">
              {days.map((date, dayIndex) => {
                const daySlots = slotsForPsychologist(id, date)
                const closedLabel = recurringClosedLabel(id, date)
                const halfDayNote = recurringHalfDayNote(id, date)
                const dayRecords = daySlots.map((time) => occupancy.get(occupancyKey(id, date, time)))
                const visibleSlots = daySlots.filter((time) =>
                  slotMatchesFilter(occupancy.get(occupancyKey(id, date, time)), filter),
                )
                const isToday = date === today

                return (
                  <div
                    key={date}
                    className={`overflow-visible rounded-xl p-2 ${isToday ? 'bg-teal-50 ring-1 ring-teal-200' : 'bg-slate-50'}`}
                  >
                    <p className="text-xs font-semibold text-slate-800">{formatTurkishWeekday(date)}</p>
                    <p className="mb-2 text-[11px] text-slate-500">{formatTurkishDayMonth(date)}</p>
                    {halfDayNote ? <p className="mb-2 text-[11px] font-medium text-amber-800">{halfDayNote}</p> : null}
                    {daySlots.length === 0 ? (
                      <p className="rounded-md border border-slate-200 bg-white px-2 py-3 text-center text-xs font-medium text-slate-500">
                        {closedLabel}
                      </p>
                    ) : visibleSlots.length === 0 ? (
                      <p className="text-xs text-slate-400">—</p>
                    ) : (
                      <div className="flex flex-col">
                        {visibleSlots.map((time, slotIndex) => {
                          const record = occupancy.get(occupancyKey(id, date, time))
                          const note = slotNote(record)
                          const eligible = !record
                            ? eligibleTestsForSlot(occupancy, id, date, time)
                            : []
                          const freeSummary = !record ? eligibleTestsSummary(time, eligible) : undefined
                          const pairRole = pairedSlotRole(record, dayRecords)
                          const color = !record
                            ? 'slot-free'
                            : record.status === 'booked'
                              ? bookedSlotClass(record)
                              : 'slot-blocked'
                          const pairClass =
                            pairRole === 'start' ? 'slot-pair-start' : pairRole === 'continue' ? 'slot-pair-continue' : ''
                          return (
                            <button
                              key={time}
                              type="button"
                              title={freeSummary}
                              aria-label={freeSummary}
                              onClick={() => {
                                if (!record) openFree(id, date, time)
                                else if (record.status === 'booked') openBooked(record)
                                else openBlocked(record)
                              }}
                              className={`group slot-btn ${color} ${pairClass} ${slotIndex === 0 || pairRole === 'continue' ? '' : 'mt-1'}`}
                            >
                              <span className="flex items-center justify-between gap-1">
                                <span className="font-medium">{time}</span>
                                {record?.status === 'booked' ? <TestTypeBadge testType={record.test_type} /> : null}
                              </span>
                              {record?.status === 'booked' ? (
                                <span className="mt-0.5 flex flex-wrap items-center gap-1 text-[11px] font-medium">
                                  <span>Dolu</span>
                                  {pairRole ? <span className="rounded bg-white/70 px-1">Eş slot</span> : null}
                                  {note ? <span>· Not</span> : null}
                                </span>
                              ) : null}
                              {record?.status === 'blocked' ? (
                                <span className="mt-0.5 block text-[11px] font-medium">
                                  {record.block_reason ?? 'Kapalı'}
                                  {note ? <span className="ml-1">· Not</span> : null}
                                </span>
                              ) : null}
                              {!record ? <span className="mt-0.5 block text-[11px] font-medium">Boş</span> : null}
                              {note ? (
                                <span className="mt-0.5 block truncate text-[11px] font-normal opacity-80">{note}</span>
                              ) : null}
                              {!record ? <EligibleTestsTooltip tests={eligible} dayIndex={dayIndex} /> : null}
                              {note ? <NoteTooltip note={note} /> : null}
                            </button>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </section>
        ))}
      </div>

      {modal ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-lg">
            {modal.kind === 'free' ? (
              <>
                <h3 className="text-lg font-semibold">Boş slot</h3>
                <p className="mt-1 text-sm text-slate-600">
                  {PSYCHOLOGIST_LABELS[modal.psychologist]} · {formatTurkishShort(modal.date)} · {modal.time}
                </p>
                {(() => {
                  const eligible = eligibleTestsForSlot(
                    occupancy,
                    modal.psychologist,
                    modal.date,
                    modal.time,
                  )
                  return (
                    <>
                      <p className="mt-3 text-sm font-medium">Verilebilecek testler</p>
                      <EligibleTestsList tests={eligible} />
                      <label className="mt-3 block text-sm font-medium">
                        Açıklama (isteğe bağlı)
                        <input
                          value={bookNote}
                          maxLength={200}
                          onChange={(event) => setBookNote(event.target.value)}
                          placeholder="Açıklama ekleyin..."
                          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                        />
                      </label>
                      <p className="mt-3 text-sm font-medium">Verildi</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {eligible.map((item) => (
                          <button
                            key={item.testType}
                            type="button"
                            className="btn btn-primary px-3 py-1.5"
                            onClick={async () => {
                              const times = bookingTimes(
                                modal.psychologist,
                                modal.date,
                                modal.time,
                                item.testType,
                              )
                              if (!times) return
                              const needed = times.filter((slotTime) =>
                                occupancy.get(occupancyKey(modal.psychologist, modal.date, slotTime)),
                              )
                              if (needed.length > 0) {
                                setMessage('Eşleşen slotlardan biri dolu.')
                                return
                              }
                              await runAction(
                                () =>
                                  bookSlots({
                                    psychologist: modal.psychologist,
                                    date: modal.date,
                                    times,
                                    testType: item.testType as TestType,
                                    note: bookNote,
                                  }),
                                'Randevu verildi.',
                                'Randevu kaydedilemedi.',
                              )
                            }}
                          >
                            {eligibleTestLabel(item)}
                          </button>
                        ))}
                      </div>
                    </>
                  )
                })()}

                <p className="mt-4 text-sm font-medium">İzin / Kapalı Ekle</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(
                    [
                      ['slot', 'Tek slot'],
                      ['morning', 'Sabah'],
                      ['afternoon', 'Öğleden sonra'],
                      ['day', 'Tüm gün'],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setScope(value)}
                      className={`btn-toggle ${scope === value ? 'btn-toggle-dark-active' : ''}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <input
                  value={reason}
                  maxLength={32}
                  onChange={(event) => setReason(event.target.value)}
                  className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
                <button
                  type="button"
                  className="btn btn-warning mt-3"
                  onClick={async () => {
                    const times =
                      scope === 'slot'
                        ? [modal.time]
                        : scope === 'day'
                          ? slotsForPsychologist(modal.psychologist, modal.date)
                          : halfDaySlots(modal.psychologist, modal.date, scope)
                    await runAction(
                      () =>
                        blockSlots({
                          psychologist: modal.psychologist,
                          date: modal.date,
                          times,
                          reason,
                        }),
                      'İzin / kapalı kaydedildi.',
                      'İzin / kapalı kaydedilemedi.',
                    )
                  }}
                >
                  İzin / Kapalı Ekle
                </button>
              </>
            ) : null}

            {modal.kind === 'booked' ? (
              <>
                <h3 className="text-lg font-semibold">Verildi</h3>
                <p className="mt-1 text-sm text-slate-600">
                  {PSYCHOLOGIST_LABELS[modal.slot.psychologist]} · {formatTurkishShort(modal.slot.slot_date)} ·{' '}
                  {modal.slot.slot_time} · {modal.slot.test_type}
                </p>
                {(() => {
                  const pair = pairedGroupSlots(slots, modal.slot)
                  if (pair.length < 2) return null
                  const ordered = [...pair].sort((a, b) => a.slot_time.localeCompare(b.slot_time))
                  return (
                    <div className="mt-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-950">
                      <p className="font-medium">Eşleşmiş randevu</p>
                      <ul className="mt-1 space-y-1">
                        {ordered.map((item) => (
                          <li key={`${item.psychologist}|${item.slot_time}`}>
                            {item.slot_time} {item.test_type} ({PSYCHOLOGIST_LABELS[item.psychologist]})
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2">İptal edilirse her iki slot da boşa çekilir.</p>
                    </div>
                  )
                })()}
                <label className="mt-3 block text-sm font-medium">
                  Test türü
                  <select
                    value={editTestType}
                    onChange={(event) => setEditTestType(event.target.value as StoredTestType)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                  >
                    {EDITABLE_TEST_TYPES.map((testType) => (
                      <option key={testType} value={testType}>
                        {testType === 'OTHER' ? 'Diğer' : testType}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="mt-3 block text-sm font-medium">
                  Açıklama
                  <textarea
                    value={editNote}
                    maxLength={200}
                    rows={3}
                    placeholder="Açıklama ekleyin..."
                    onChange={(event) => setEditNote(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                  />
                </label>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={async () => {
                      await runAction(
                        () =>
                          updateSlotDetails(modal.slot, {
                            note: editNote,
                            testType: editTestType,
                          }),
                        'Slot güncellendi.',
                        'Slot güncellenemedi.',
                      )
                    }}
                  >
                    Kaydet
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={async () => {
                      const pair = pairedGroupSlots(slots, modal.slot)
                      if (pair.length > 1) {
                        const confirmed = window.confirm(
                          'Bu randevu eşleşmiş iki slottan oluşur. İptal edilirse her iki slot da boşa çekilecektir. Devam etmek istiyor musunuz?',
                        )
                        if (!confirmed) return
                      }
                      await runAction(
                        () => cancelBooking(modal.slot),
                        pair.length > 1 ? 'Eşleşmiş slotlar boşa çekildi.' : 'Slot boşa çekildi.',
                        'Slot boşa çekilemedi.',
                      )
                    }}
                  >
                    Boşa Çek
                  </button>
                </div>
              </>
            ) : null}

            {modal.kind === 'blocked' ? (
              <>
                <h3 className="text-lg font-semibold">İzin / Kapalı</h3>
                <p className="mt-1 text-sm text-slate-600">
                  {modal.slot.block_reason} · {formatTurkishShort(modal.slot.slot_date)} · {modal.slot.slot_time}
                </p>
                <label className="mt-3 block text-sm font-medium">
                  Neden
                  <input
                    value={editBlockReason}
                    maxLength={32}
                    onChange={(event) => setEditBlockReason(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                  />
                </label>
                <label className="mt-3 block text-sm font-medium">
                  Açıklama
                  <textarea
                    value={editNote}
                    maxLength={200}
                    rows={3}
                    placeholder="Açıklama ekleyin..."
                    onChange={(event) => setEditNote(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                  />
                </label>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={async () => {
                      await runAction(
                        () =>
                          updateSlotDetails(modal.slot, {
                            note: editNote,
                            blockReason: editBlockReason,
                          }),
                        'Blok güncellendi.',
                        'Blok güncellenemedi.',
                      )
                    }}
                  >
                    Kaydet
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={async () => {
                      const pair = pairedGroupSlots(slots, modal.slot)
                      if (pair.length > 1) {
                        const confirmed = window.confirm(
                          'Bu kayıt eşleşmiş slotlarla bağlıdır. İptal edilirse her iki slot da boşa çekilecektir. Devam etmek istiyor musunuz?',
                        )
                        if (!confirmed) return
                      }
                      await runAction(
                        () => clearSlot(modal.slot),
                        pair.length > 1 ? 'Eşleşmiş slotlar boşa çekildi.' : 'Blok kaldırıldı.',
                        'Blok kaldırılamadı.',
                      )
                    }}
                  >
                    Boşa Çek
                  </button>
                </div>
              </>
            ) : null}

            <div className="mt-5 border-t border-slate-100 pt-4">
              <button type="button" className="btn btn-secondary" onClick={() => setModal(null)}>
                Kapat
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function legendClass(type: (typeof FAIRNESS_TEST_TYPES)[number]): string {
  switch (type) {
    case 'WISC-R':
      return 'border-indigo-500 bg-indigo-100 text-indigo-950'
    case 'Stanford-Binet':
      return 'border-fuchsia-500 bg-fuchsia-100 text-fuchsia-950'
    case 'AGTE':
      return 'border-cyan-600 bg-cyan-100 text-cyan-950'
    case 'CPT':
      return 'border-orange-500 bg-orange-100 text-orange-950'
    case 'WISC-IV':
      return 'border-blue-600 bg-blue-100 text-blue-950'
    default:
      return 'border-slate-500 bg-slate-200 text-slate-950'
  }
}
