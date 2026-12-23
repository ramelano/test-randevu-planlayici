import { useMemo, useState } from 'react'
import { bookComboSlots, bookSlots } from '../lib/api'
import { formatErrorMessage } from '../lib/errors'
import {
  addMonthsIso,
  formatTurkishDate,
  minStartDate,
  todayIso,
} from '../lib/dates'
import {
  facultyWiscIvBlocked,
  formatComboLabel,
  groupRecommendationsByDate,
  rankBookings,
} from '../lib/recommend'
import { comboGapBadge, SECONDARY_PRIORITY_BADGE } from '../lib/schedule'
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
  const [notes, setNotes] = useState<Record<string, string>>({})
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

  const dayGroups = useMemo(() => groupRecommendationsByDate(ranked), [ranked])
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
      const note = notes[key] ?? ''
      if (item.combo) {
        await bookComboSlots({
          wiscPsychologist: item.combo.wiscPsychologist,
          date: item.date,
          wiscTime: item.combo.wiscTime,
          cptTime: item.combo.cptTime,
          note,
        })
      } else {
        await bookSlots({
          psychologist: item.psychologist,
          date: item.date,
          times: item.times,
          testType,
          note,
        })
      }
      await onChanged()
      setNotes((current) => {
        const next = { ...current }
        delete next[key]
        return next
      })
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
              className={`btn-toggle ${testType === type ? 'btn-toggle-active' : ''}`}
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
          <button type="button" className="btn btn-secondary" onClick={() => setStartDate(minimum)}>
            +11 gün
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setStartDate(addMonthsIso(today, 1))}
          >
            +1 ay
          </button>
          <button
            type="button"
            className="btn btn-secondary"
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
              className={`btn-toggle ${doctorRule === rule ? 'btn-toggle-amber-active' : ''}`}
            >
              {DOCTOR_RULE_LABELS[rule]}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Varsayılan en erken tarih {formatTurkishDate(minimum)}. Seçilen tarihten itibaren uyumlu slotlar gün gün listelenir.{' '}
          {DOCTOR_RULE_HELP[doctorRule]}
          {testType === COMBO_TEST_TYPE
            ? ' WISC-R her zaman CPT’den önce gelir. Öncelik Meryem, Kübra ve Evrim’dedir; Gülçin yalnızca CPT yoğunluğu düşük günlerde ikincil seçenek olarak yazılır.'
            : ''}
          {testType === 'WISC-R' || testType === 'Stanford-Binet'
            ? ' Öncelik diğer psikologlardadır; Gülçin yalnızca CPT yoğunluğu düşük günlerde ikincil seçenek olarak önerilir.'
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

      {!wiscBlocked && dayGroups.length === 0 ? (
        <p className="rounded-xl bg-white p-4 text-sm text-slate-600">Uygun boş slot bulunamadı.</p>
      ) : null}

      {!wiscBlocked
        ? dayGroups.map((group, groupIndex) => (
            <section key={group.date} className="rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="text-lg font-semibold text-slate-900">{formatTurkishDate(group.date)}</h2>
              <p className="mt-1 text-xs text-slate-500">{group.items.length} öneri</p>
              <ul className="mt-3 space-y-3">
                {group.items.map((item, itemIndex) => {
                  const key = bookingKey(item)
                  const isTop = groupIndex === 0 && itemIndex === 0
                  return (
                    <li
                      key={key}
                      className={`rounded-xl border px-4 py-3 ${
                        isTop ? 'border-2 border-teal-600 bg-teal-50/40' : 'border-slate-200 bg-slate-50'
                      }`}
                    >
                      {isTop ? (
                        <p className="text-xs font-semibold uppercase tracking-wide text-teal-700">1. Öneri</p>
                      ) : null}
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <p className="font-medium">
                            {item.combo ? 'WISC-R + CPT' : PSYCHOLOGIST_LABELS[item.psychologist]}
                          </p>
                          <p className="text-sm text-slate-700">
                            {item.combo ? formatComboLabel(item) : item.times.join(' + ')}
                          </p>
                          <div className="mt-2 flex flex-wrap gap-2">
                            {item.combo ? (
                              <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800">
                                {comboGapBadge(item.combo.gapMinutes)}
                              </span>
                            ) : null}
                            {item.secondaryPriority ? (
                              <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900">
                                {SECONDARY_PRIORITY_BADGE}
                              </span>
                            ) : null}
                          </div>
                          {item.rationale ? (
                            <p className="mt-2 text-sm text-slate-600">{item.rationale}</p>
                          ) : null}
                        </div>
                      </div>
                      <label className="mt-3 block text-sm">
                        <span className="mb-1 block text-slate-600">Açıklama (isteğe bağlı)</span>
                        <input
                          value={notes[key] ?? ''}
                          maxLength={200}
                          onChange={(event) =>
                            setNotes((current) => ({ ...current, [key]: event.target.value }))
                          }
                          placeholder="Açıklama ekleyin..."
                          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={busyKey !== ''}
                        onClick={() => markGiven(item)}
                        className="btn btn-primary mt-3"
                      >
                        Verildi İşaretle
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))
        : null}
    </div>
  )
}
