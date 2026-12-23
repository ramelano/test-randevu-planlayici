import { useMemo, useState } from 'react'
import { bookComboSlots, bookSlots } from '../lib/api'
import { formatErrorMessage } from '../lib/errors'
import {
  addMonthsIso,
  formatTurkishDate,
  minStartDate,
  todayIso,
} from '../lib/dates'
import { facultyWiscIvBlocked, formatComboLabel, rankBookings } from '../lib/recommend'
import { comboGapBadge } from '../lib/schedule'
import type { DoctorRule, PsychologistId, RankedBooking, SlotRecord, TestType, UploadRecord } from '../lib/types'
import { COMBO_TEST_TYPE, DOCTOR_RULES, PSYCHOLOGIST_LABELS, PSYCHOLOGISTS, TEST_DURATIONS, TEST_TYPES } from '../lib/types'
import { FairnessBar } from './FairnessBar'

const DOCTOR_RULE_LABELS: Record<DoctorRule, string> = {
  assistant: 'Asistan Hastası',
  omer_necati: 'Dr. Ömer / Dr. Necati',
  fatma_hursit: 'Dr. Fatma / Dr. Hurşit',
}

const DOCTOR_RULE_HELP: Record<DoctorRule, string> = {
  assistant: 'Asistan hastası.',
  omer_necati: 'Dr. Ömer ve Dr. Necati hastalarında Cuma ve öğleden sonra slotları kapalıdır.',
  fatma_hursit: 'Dr. Fatma ve Dr. Hurşit hastalarında yalnızca Cuma günleri kapalıdır; Pzt–Per öğleden sonra açıktır.',
}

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
  const [doctorRule, setDoctorRule] = useState<DoctorRule>('assistant')
  const [filter, setFilter] = useState<PsychologistId | 'all'>('all')
  const [busyKey, setBusyKey] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const ranked = useMemo(
    () =>
      rankBookings(slots, {
        testType,
        startDate,
        doctorRule,
        psychologistFilter: filter,
        today,
      }),
    [slots, testType, startDate, doctorRule, filter, today],
  )

  const recommendation = ranked[0]
  const alternatives = ranked.slice(1, 11)
  const wiscBlocked = facultyWiscIvBlocked(testType, doctorRule)

  function bookingKey(item: RankedBooking): string {
    if (item.combo) {
      return `${item.combo.wiscPsychologist}|${item.date}|${item.combo.wiscTime}|${item.combo.cptTime}`
    }
    return `${item.psychologist}|${item.date}|${item.times.join(',')}`
  }

  async function markGiven(item: RankedBooking) {
    const key = bookingKey(item)
    setBusyKey(key)
    setMessage('')
    setError('')
    try {
      if (item.combo) {
        await bookComboSlots({
          wiscPsychologist: item.combo.wiscPsychologist,
          date: item.date,
          wiscTime: item.combo.wiscTime,
          cptTime: item.combo.cptTime,
        })
      } else {
        await bookSlots({
          psychologist: item.psychologist,
          date: item.date,
          times: item.times,
          testType,
        })
      }
      await onChanged()
      setMessage('Randevu verildi olarak işaretlendi.')
    } catch (caught) {
      setError(formatErrorMessage(caught, 'Kayıt sırasında hata oluştu. Slot dolu olabilir.'))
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
            +11 gün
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
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Hasta türü">
          {DOCTOR_RULES.map((rule) => (
            <button
              key={rule}
              type="button"
              onClick={() => setDoctorRule(rule)}
              className={`rounded-full px-3 py-1.5 text-sm ${
                doctorRule === rule ? 'bg-amber-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {DOCTOR_RULE_LABELS[rule]}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Varsayılan en erken tarih {formatTurkishDate(minimum)}. Seçilen tarihten itibaren uyumlu slotlar listelenir.{' '}
          {DOCTOR_RULE_HELP[doctorRule]}
          {testType === COMBO_TEST_TYPE
            ? ' WISC-R Meryem, Kübra veya Evrim’e; CPT aynı gün Gülçin’e yazılır. Gülçin’e WISC-R verilmez.'
            : ''}
        </p>
      </section>

      <FairnessBar slots={slots} uploads={uploads} today={today} />

      {wiscBlocked ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          WISC-IV yalnızca 13:15–15:15 öğleden sonra uygulanır. Dr. Ömer ve Dr. Necati hastalarında öğleden sonra slotları kapalı olduğu için bu test planlanamaz.
        </div>
      ) : null}

      {message ? <p className="text-sm text-teal-800">{message}</p> : null}
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}

      {recommendation && !wiscBlocked ? (
        <article className="rounded-2xl border-2 border-teal-600 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">1. Öneri</p>
          <h2 className="mt-1 text-xl font-semibold">
            {recommendation.combo
              ? 'WISC-R + CPT'
              : PSYCHOLOGIST_LABELS[recommendation.psychologist]}
          </h2>
          <p className="mt-1 text-lg">{formatTurkishDate(recommendation.date)}</p>
          <p className="text-lg font-medium">
            {recommendation.combo ? formatComboLabel(recommendation) : recommendation.times.join(' + ')}
          </p>
          {recommendation.combo ? (
            <p className="mt-2">
              <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800">
                {comboGapBadge(recommendation.combo.gapMinutes)}
              </span>
            </p>
          ) : null}
          <p className="mt-2 text-sm text-slate-600">{recommendation.rationale}</p>
          <button
            type="button"
            disabled={busyKey !== ''}
            onClick={() => markGiven(recommendation)}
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
              const key = bookingKey(item)
              return (
                <li
                  key={key}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3"
                >
                  <div>
                    <p className="font-medium">
                      {item.combo ? 'WISC-R + CPT' : PSYCHOLOGIST_LABELS[item.psychologist]}
                    </p>
                    <p className="text-sm text-slate-600">
                      {formatTurkishDate(item.date)} ·{' '}
                      {item.combo ? formatComboLabel(item) : item.times.join(' + ')}
                    </p>
                    {item.combo ? (
                      <p className="mt-1">
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {comboGapBadge(item.combo.gapMinutes)}
                        </span>
                      </p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={busyKey !== ''}
                    onClick={() => markGiven(item)}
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
