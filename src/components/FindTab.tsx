import { useMemo, useState } from 'react'
import { bookSlots } from '../lib/api'
import {
  addMonthsIso,
  formatTurkishDate,
  minStartDate,
  todayIso,
} from '../lib/dates'
import { facultyWiscIvBlocked, rankBookings } from '../lib/recommend'
import type { PsychologistId, SlotRecord, TestType, UploadRecord } from '../lib/types'
import { PSYCHOLOGIST_LABELS, PSYCHOLOGISTS, TEST_DURATIONS, TEST_TYPES } from '../lib/types'
import { FairnessBar } from './FairnessBar'

export function FindTab({
  slots,
  uploads,
  onChanged,
}: {
  slots: SlotRecord[]
  uploads: UploadRecord[]
  onChanged: () => Promise<void>
}) {
  const today = todayIso()
  const minimum = minStartDate(today)
  const [testType, setTestType] = useState<TestType>('WISC-R')
  const [startDate, setStartDate] = useState(minimum)
  const [facultyPatient, setFacultyPatient] = useState(false)
  const [filter, setFilter] = useState<PsychologistId | 'all'>('all')
  const [busyKey, setBusyKey] = useState('')
  const [message, setMessage] = useState('')

  const ranked = useMemo(
    () =>
      rankBookings(slots, {
        testType,
        startDate,
        facultyPatient,
        psychologistFilter: filter,
        today,
      }),
    [slots, testType, startDate, facultyPatient, filter, today],
  )

  const recommendation = ranked[0]
  const alternatives = ranked.slice(1, 11)
  const wiscBlocked = facultyWiscIvBlocked(testType, facultyPatient)

  async function markGiven(psychologist: PsychologistId, date: string, times: string[]) {
    const key = `${psychologist}|${date}|${times.join(',')}`
    setBusyKey(key)
    setMessage('')
    try {
      await bookSlots({ psychologist, date, times, testType })
      await onChanged()
      setMessage('Randevu verildi olarak işaretlendi.')
    } catch {
      setMessage('Kayıt sırasında hata oluştu. Slot dolu olabilir.')
    } finally {
      setBusyKey('')
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap gap-2">
          {TEST_TYPES.map((type) => (
            <button
              key={type}
              type="button"
              onClick={() => setTestType(type)}
              className={`rounded-full px-3 py-1.5 text-sm ${
                testType === type ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {type} · {TEST_DURATIONS[type]} dk
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-slate-600">Başlangıç tarihi</span>
            <input
              type="date"
              min={minimum}
              value={startDate}
              onChange={(event) => setStartDate(event.target.value || minimum)}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
          </label>
          <button type="button" className="rounded-lg bg-slate-100 px-3 py-2 text-sm" onClick={() => setStartDate(minimum)}>
            +10 gün
          </button>
          <button
            type="button"
            className="rounded-lg bg-slate-100 px-3 py-2 text-sm"
            onClick={() => setStartDate(addMonthsIso(today, 1))}
          >
            +1 ay
          </button>
          <button
            type="button"
            className="rounded-lg bg-slate-100 px-3 py-2 text-sm"
            onClick={() => setStartDate(addMonthsIso(today, 3))}
          >
            +3 ay
          </button>
          <button
            type="button"
            onClick={() => setFacultyPatient((value) => !value)}
            className={`rounded-lg px-3 py-2 text-sm ${
              facultyPatient ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700'
            }`}
          >
            Öğretim Üyesi Hastası — Dr. Ömer, Hurşit, Necati, Fatma
          </button>
          <label className="text-sm">
            <span className="mb-1 block text-slate-600">Psikolog</span>
            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value as PsychologistId | 'all')}
              className="rounded-lg border border-slate-300 px-3 py-2"
            >
              <option value="all">Tümü (Adil Öneri)</option>
              {PSYCHOLOGISTS.map((id) => (
                <option key={id} value={id}>
                  {PSYCHOLOGIST_LABELS[id]}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Varsayılan en erken tarih {formatTurkishDate(minimum)}. Seçilen tarihten itibaren uyumlu slotlar listelenir.
          {facultyPatient ? ' Öğretim üyesi hastasında Cuma ve öğleden sonra slotları kapalıdır.' : ' Asistan hastası.'}
        </p>
      </section>

      <FairnessBar slots={slots} uploads={uploads} today={today} />

      {wiscBlocked ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          WISC-IV yalnızca 13:15–15:15 öğleden sonra uygulanır. Öğretim üyesi hastası seçiliyken öğleden sonra
          slotları kapalı olduğu için bu test planlanamaz.
        </div>
      ) : null}

      {message ? <p className="text-sm text-teal-800">{message}</p> : null}

      {recommendation && !wiscBlocked ? (
        <article className="rounded-2xl border-2 border-teal-600 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">1. Öneri</p>
          <h2 className="mt-1 text-xl font-semibold">{PSYCHOLOGIST_LABELS[recommendation.psychologist]}</h2>
          <p className="mt-1 text-lg">{formatTurkishDate(recommendation.date)}</p>
          <p className="text-lg font-medium">{recommendation.times.join(' + ')}</p>
          <p className="mt-2 text-sm text-slate-600">{recommendation.rationale}</p>
          <button
            type="button"
            disabled={busyKey !== ''}
            onClick={() =>
              markGiven(recommendation.psychologist, recommendation.date, recommendation.times)
            }
            className="mt-4 rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800"
          >
            Verildi İşaretle
          </button>
        </article>
      ) : !wiscBlocked ? (
        <p className="rounded-xl bg-white p-4 text-sm text-slate-600">Uygun boş slot bulunamadı.</p>
      ) : null}

      {alternatives.length > 0 && !wiscBlocked ? (
        <section>
          <h3 className="mb-2 font-medium">Sonraki Alternatifler</h3>
          <ul className="space-y-2">
            {alternatives.map((item) => {
              const key = `${item.psychologist}|${item.date}|${item.times.join(',')}`
              return (
                <li
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
                >
                  <div>
                    <p className="font-medium">{PSYCHOLOGIST_LABELS[item.psychologist]}</p>
                    <p className="text-sm text-slate-600">
                      {formatTurkishDate(item.date)} · {item.times.join(' + ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyKey !== ''}
                    onClick={() => markGiven(item.psychologist, item.date, item.times)}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm text-white"
                  >
                    Verildi
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
