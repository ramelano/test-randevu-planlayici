import { useState, type DragEvent } from 'react'
import { applyParsedPdf, findManualConflicts } from '../lib/api'
import { formatTurkishShort } from '../lib/dates'
import { formatErrorMessage } from '../lib/errors'
import type { ParsedPdf, PsychologistId, SlotRecord } from '../lib/types'
import { PSYCHOLOGIST_LABELS, PSYCHOLOGISTS } from '../lib/types'

type Preview = {
  fileName: string
  parsed: ParsedPdf
  conflicts: { slot_date: string; slot_time: string }[]
}

type CardState = {
  busy: boolean
  error: string
  preview: Preview | null
  mode: 'pdf' | 'keep-manual' | undefined
  saved: boolean
  mismatch: PsychologistId | null
}

const EMPTY_CARD: CardState = {
  busy: false,
  error: '',
  preview: null,
  mode: undefined,
  saved: false,
  mismatch: null,
}

function emptyCards(): Record<PsychologistId, CardState> {
  return {
    gulcin: { ...EMPTY_CARD },
    meryem: { ...EMPTY_CARD },
    kubra: { ...EMPTY_CARD },
    evrim: { ...EMPTY_CARD },
  }
}

function firstPdf(fileList: FileList | File[]): File | null {
  return [...fileList].find((file) => file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) ?? null
}

export function PdfTab({
  slots,
  onChanged,
}: {
  slots: SlotRecord[]
  onChanged: () => Promise<void>
}) {
  const [cards, setCards] = useState<Record<PsychologistId, CardState>>(emptyCards)

  function patchCard(psychologist: PsychologistId, patch: Partial<CardState>) {
    setCards((current) => ({
      ...current,
      [psychologist]: { ...current[psychologist], ...patch },
    }))
  }

  async function handleFile(psychologist: PsychologistId, fileList: FileList | File[]) {
    const file = firstPdf(fileList)
    if (!file) {
      patchCard(psychologist, { error: 'PDF dosyası seçin.', preview: null, saved: false, mismatch: null })
      return
    }

    patchCard(psychologist, {
      busy: true,
      error: '',
      preview: null,
      mode: undefined,
      saved: false,
      mismatch: null,
    })

    try {
      const { parsePdfFile } = await import('../lib/pdfExtract')
      const parsed = await parsePdfFile(file, psychologist)
      const mismatch = parsed.psychologist !== psychologist ? parsed.psychologist : null
      patchCard(psychologist, {
        busy: false,
        preview: {
          fileName: file.name,
          parsed,
          conflicts: findManualConflicts(slots, parsed),
        },
        mismatch,
        error: mismatch
          ? `Bu PDF ${PSYCHOLOGIST_LABELS[mismatch]} adına görünüyor; yine de bu kutudan kaydetmek istemiyorsanız ilgili psikoloğun kutusuna yükleyin.`
          : '',
      })
    } catch (caught) {
      patchCard(psychologist, {
        busy: false,
        preview: null,
        mismatch: null,
        error: formatErrorMessage(caught, 'PDF okunamadı.'),
      })
    }
  }

  function onDrop(psychologist: PsychologistId, event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    void handleFile(psychologist, event.dataTransfer.files)
  }

  async function confirm(psychologist: PsychologistId) {
    const card = cards[psychologist]
    const preview = card.preview
    if (!preview) return
    if (card.mismatch) {
      patchCard(psychologist, {
        error: `Bu PDF ${PSYCHOLOGIST_LABELS[card.mismatch]} adına görünüyor; yine de bu kutudan kaydetmek istemiyorsanız ilgili psikoloğun kutusuna yükleyin.`,
      })
      return
    }
    const mode = preview.conflicts.length > 0 ? card.mode : 'pdf'
    if (!mode) {
      patchCard(psychologist, { error: 'Elle işaretli slotlar için birleştirme seçeneğini seçin.' })
      return
    }
    patchCard(psychologist, { busy: true, error: '' })
    try {
      await applyParsedPdf(preview.parsed, slots, mode)
      await onChanged()
      patchCard(psychologist, {
        busy: false,
        preview: null,
        mode: undefined,
        mismatch: null,
        saved: true,
        error: '',
      })
    } catch (caught) {
      patchCard(psychologist, {
        busy: false,
        error: formatErrorMessage(caught, 'PDF kaydedilemedi.'),
      })
    }
  }

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {PSYCHOLOGISTS.map((psychologist) => {
        const card = cards[psychologist]
        const preview = card.preview
        return (
          <article key={psychologist} className="rounded-2xl border border-slate-200 bg-white p-4">
            <h3 className="font-medium">{PSYCHOLOGIST_LABELS[psychologist]}</h3>
            <label
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => onDrop(psychologist, event)}
              className="mt-3 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-teal-300 bg-slate-50 px-4 py-8 text-center"
            >
              <p className="text-sm font-medium">Enlil PDF dosyasını sürükleyin veya seçin</p>
              <p className="mt-1 text-xs text-slate-500">Ayrıştırma yalnızca tarayıcıda yapılır</p>
              <input
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(event) => {
                  if (event.target.files) void handleFile(psychologist, event.target.files)
                  event.target.value = ''
                }}
              />
            </label>

            {card.busy ? <p className="mt-3 text-sm text-slate-600">İşleniyor…</p> : null}
            {card.error ? <p className="mt-3 text-sm text-rose-700">{card.error}</p> : null}
            {card.saved ? (
              <p className="mt-3 rounded-xl bg-teal-50 p-3 text-sm text-teal-900">PDF kaydedildi.</p>
            ) : null}

            {preview ? (
              <div className="mt-3">
                <p className="text-sm font-medium text-slate-800">{preview.fileName}</p>
                <p className="text-sm text-slate-600">
                  {formatTurkishShort(preview.parsed.date_from)} – {formatTurkishShort(preview.parsed.date_to)}
                </p>
                <p className="text-sm text-slate-600">
                  Dolu: {preview.parsed.booked_count} · Kapalı: {preview.parsed.blocked_count}
                </p>

                {preview.conflicts.length > 0 ? (
                  <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                    <p>
                      PDF’te boş görünen {preview.conflicts.length} elle işaretli slot var:{' '}
                      {preview.conflicts
                        .map((item) => `${formatTurkishShort(item.slot_date)} ${item.slot_time}`)
                        .join(', ')}
                    </p>
                    <div className="mt-2 flex flex-col gap-2">
                      <button
                        type="button"
                        className={`rounded-lg px-3 py-2 text-left ${card.mode === 'pdf' ? 'bg-amber-700 text-white' : 'bg-white'}`}
                        onClick={() => patchCard(psychologist, { mode: 'pdf' })}
                      >
                        PDF’i esas al (elle işaretlileri temizle)
                      </button>
                      <button
                        type="button"
                        className={`rounded-lg px-3 py-2 text-left ${
                          card.mode === 'keep-manual' ? 'bg-amber-700 text-white' : 'bg-white'
                        }`}
                        onClick={() => patchCard(psychologist, { mode: 'keep-manual' })}
                      >
                        PDF’i uygula, elle işaretlileri koru
                      </button>
                    </div>
                  </div>
                ) : null}

                <button
                  type="button"
                  disabled={card.busy || Boolean(card.mismatch)}
                  onClick={() => void confirm(psychologist)}
                  className="mt-3 rounded-lg bg-teal-700 px-4 py-2 text-sm text-white disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  Onayla ve kaydet
                </button>
              </div>
            ) : null}
          </article>
        )
      })}
    </div>
  )
}
