import { useMemo, useState } from 'react'
import { blockSlots, bookSlots, cancelBooking, clearSlot, updateSlotDetails } from '../lib/api'
import { formatErrorMessage } from '../lib/errors'
import {
  addDaysIso,
  formatTurkishDate,
  formatTurkishShort,
  isWeekend,
  minStartDate,
  mondayOfWeek,
  todayIso,
} from '../lib/dates'
import {
  bookingTimes,
  buildOccupancy,
  compatibleTestsForSlot,
  halfDaySlots,
  occupancyKey,
  pairedGroupSlots,
  slotsForPsychologist,
} from '../lib/schedule'
import type { PsychologistId, SlotRecord, StoredTestType, TestType } from '../lib/types'
import { PSYCHOLOGIST_LABELS, PSYCHOLOGISTS } from '../lib/types'

const EDITABLE_TEST_TYPES: StoredTestType[] = [
  'WISC-R',
  'Stanford-Binet',
  'AGTE',
  'CPT',
  'WISC-IV',
  'OTHER',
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

function NoteTooltip({ note }: { note: string }) {
  return (
    <span className="pointer-events-none absolute left-0 top-full z-30 mt-1 hidden max-w-xs whitespace-normal break-words rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lg group-hover:block">
      {note}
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
  const visible = psychologist === 'all' ? PSYCHOLOGISTS : [psychologist]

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
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="rounded-lg bg-white px-3 py-2 text-sm" onClick={() => setWeekStart(addDaysIso(weekStart, -7))}>
          Önceki hafta
        </button>
        <button type="button" className="rounded-lg bg-white px-3 py-2 text-sm" onClick={() => setWeekStart(mondayOfWeek(today))}>
          Bugün
        </button>
        <button
          type="button"
          className="rounded-lg bg-white px-3 py-2 text-sm"
          onClick={() => {
            let date = minStartDate(today)
            while (isWeekend(date)) date = addDaysIso(date, 1)
            setWeekStart(mondayOfWeek(date))
          }}
        >
          +10g
        </button>
        <button type="button" className="rounded-lg bg-white px-3 py-2 text-sm" onClick={() => setWeekStart(addDaysIso(weekStart, 7))}>
          Sonraki hafta
        </button>
        <div className="ml-auto flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPsychologist('all')}
            className={`rounded-full px-3 py-1.5 text-sm ${psychologist === 'all' ? 'bg-teal-700 text-white' : 'bg-white'}`}
          >
            Karşılaştır
          </button>
          {PSYCHOLOGISTS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setPsychologist(id)}
              className={`rounded-full px-3 py-1.5 text-sm ${psychologist === id ? 'bg-teal-700 text-white' : 'bg-white'}`}
            >
              {PSYCHOLOGIST_LABELS[id]}
            </button>
          ))}
        </div>
      </div>

      {message ? <p className="text-sm text-teal-800">{message}</p> : null}
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}

      <div className="space-y-6">
        {visible.map((id) => (
          <section key={id} className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="mb-3 font-medium">{PSYCHOLOGIST_LABELS[id]}</h3>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-5">
              {days.map((date) => {
                const daySlots = slotsForPsychologist(id, date)
                return (
                  <div key={date} className="rounded-xl bg-slate-50 p-2">
                    <p className="mb-2 text-xs font-medium text-slate-600">{formatTurkishDate(date)}</p>
                    {daySlots.length === 0 ? (
                      <p className="text-xs text-slate-400">Kapalı</p>
                    ) : (
                      <div className="space-y-1">
                        {daySlots.map((time) => {
                          const record = occupancy.get(occupancyKey(id, date, time))
                          const note = slotNote(record)
                          const color = !record
                            ? 'bg-emerald-100 text-emerald-900'
                            : record.status === 'booked'
                              ? 'bg-sky-100 text-sky-900'
                              : 'bg-amber-100 text-amber-950'
                          const bookedLabel = record?.test_type ? `${record.test_type} · Dolu` : 'Dolu'
                          return (
                            <button
                              key={time}
                              type="button"
                              title={note ?? undefined}
                              onClick={() => {
                                if (!record) openFree(id, date, time)
                                else if (record.status === 'booked') openBooked(record)
                                else openBlocked(record)
                              }}
                              className={`group relative block w-full rounded-md px-2 py-1 text-left text-xs ${color}`}
                            >
                              <span className="font-medium">{time}</span>
                              {record?.status === 'booked' ? (
                                <span className="ml-1">
                                  {bookedLabel}
                                  {note ? <span className="ml-1 text-sky-700">· Not</span> : null}
                                </span>
                              ) : null}
                              {record?.status === 'blocked' ? (
                                <span className="ml-1">
                                  {record.block_reason ?? 'Kapalı'}
                                  {note ? <span className="ml-1 text-amber-800">· Not</span> : null}
                                </span>
                              ) : null}
                              {!record ? <span className="ml-1">Boş</span> : null}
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
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-lg">
            {modal.kind === 'free' ? (
              <>
                <h3 className="text-lg font-semibold">Boş slot</h3>
                <p className="mt-1 text-sm text-slate-600">
                  {PSYCHOLOGIST_LABELS[modal.psychologist]} · {formatTurkishShort(modal.date)} · {modal.time}
                </p>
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
                  {compatibleTestsForSlot(modal.psychologist, modal.date, modal.time).map((test) => (
                    <button
                      key={test}
                      type="button"
                      className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm text-white"
                      onClick={async () => {
                        const times = bookingTimes(modal.psychologist, modal.date, modal.time, test)
                        if (!times) return
                        const needed = times.filter(
                          (slotTime) =>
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
                              testType: test as TestType,
                              note: bookNote,
                            }),
                          'Randevu verildi.',
                          'Randevu kaydedilemedi.',
                        )
                      }}
                    >
                      {test}
                    </button>
                  ))}
                </div>
                {compatibleTestsForSlot(modal.psychologist, modal.date, modal.time).length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">Bu slota uyumlu test yok.</p>
                ) : null}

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
                      className={`rounded-lg px-3 py-1.5 text-sm ${scope === value ? 'bg-slate-800 text-white' : 'bg-slate-100'}`}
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
                  className="mt-3 rounded-lg bg-amber-700 px-3 py-2 text-sm text-white"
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
                        {testType}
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
                    className="rounded-lg bg-teal-700 px-3 py-2 text-sm text-white"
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
                    className="rounded-lg bg-rose-700 px-3 py-2 text-sm text-white"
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
                    className="rounded-lg bg-teal-700 px-3 py-2 text-sm text-white"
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
                    className="rounded-lg bg-slate-800 px-3 py-2 text-sm text-white"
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

            <button type="button" className="mt-4 block text-sm text-slate-500" onClick={() => setModal(null)}>
              Kapat
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
