import { useState, type DragEvent } from 'react'
import { applyParsedPdf, findManualConflicts } from '../lib/api'
import { formatTurkishShort } from '../lib/dates'
import { formatErrorMessage } from '../lib/errors'
import type { ParsedPdf, SlotRecord } from '../lib/types'
import { PSYCHOLOGIST_LABELS } from '../lib/types'

type Preview = {
  fileName: string
  parsed: ParsedPdf
  conflicts: { slot_date: string; slot_time: string }[]
}

export function PdfTab({
  slots,
  onChanged,
}: {
  slots: SlotRecord[]
  onChanged: () => Promise<void>
}) {
  const [previews, setPreviews] = useState<Preview[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [modeByIndex, setModeByIndex] = useState<Record<number, 'pdf' | 'keep-manual'>>({})

  async function handleFiles(fileList: FileList | File[]) {
    const files = [...fileList].filter((file) => file.type === 'application/pdf' || file.name.endsWith('.pdf'))
    if (files.length < 1 || files.length > 4) {
      setError('1 ile 4 arasında PDF seçin.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const { parsePdfFile } = await import('../lib/pdfExtract')
      const next: Preview[] = []
      for (const file of files) {
        const parsed = await parsePdfFile(file)
        next.push({
          fileName: file.name,
          parsed,
          conflicts: findManualConflicts(slots, parsed),
        })
      }
      setPreviews(next)
      setModeByIndex({})
    } catch (caught) {
      setError(formatErrorMessage(caught, 'PDF okunamadı.'))
    } finally {
      setBusy(false)
    }
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    void handleFiles(event.dataTransfer.files)
  }

  async function confirm(index: number) {
    const preview = previews[index]
    const mode = preview.conflicts.length > 0 ? modeByIndex[index] : 'pdf'
    if (!mode) {
      setError('Elle işaretli slotlar için birleştirme seçeneğini seçin.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await applyParsedPdf(preview.parsed, slots, mode)
      await onChanged()
      setPreviews((current) => current.filter((_, itemIndex) => itemIndex !== index))
    } catch (caught) {
      setError(formatErrorMessage(caught, 'PDF kaydedilemedi.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      <label
        onDragOver={(event) => event.preventDefault()}
        onDrop={onDrop}
        className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-teal-300 bg-white px-6 py-12 text-center"
      >
        <p className="font-medium">Enlil PDF dosyalarını sürükleyin veya seçin</p>
        <p className="mt-1 text-sm text-slate-500">1–4 PDF · ayrıştırma yalnızca tarayıcıda yapılır</p>
        <input
          type="file"
          accept="application/pdf"
          multiple
          className="hidden"
          onChange={(event) => {
            if (event.target.files) void handleFiles(event.target.files)
          }}
        />
      </label>

      {busy ? <p className="text-sm text-slate-600">İşleniyor…</p> : null}
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}

      {previews.map((preview, index) => (
        <article key={`${preview.fileName}-${index}`} className="rounded-2xl border border-slate-200 bg-white p-4">
          <h3 className="font-medium">{preview.fileName}</h3>
          <p className="mt-1 text-sm text-slate-700">{PSYCHOLOGIST_LABELS[preview.parsed.psychologist]}</p>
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
                  className={`rounded-lg px-3 py-2 text-left ${modeByIndex[index] === 'pdf' ? 'bg-amber-700 text-white' : 'bg-white'}`}
                  onClick={() => setModeByIndex((current) => ({ ...current, [index]: 'pdf' }))}
                >
                  PDF’i esas al (elle işaretlileri temizle)
                </button>
                <button
                  type="button"
                  className={`rounded-lg px-3 py-2 text-left ${
                    modeByIndex[index] === 'keep-manual' ? 'bg-amber-700 text-white' : 'bg-white'
                  }`}
                  onClick={() => setModeByIndex((current) => ({ ...current, [index]: 'keep-manual' }))}
                >
                  PDF’i uygula, elle işaretlileri koru
                </button>
              </div>
            </div>
          ) : null}

          <button
            type="button"
            disabled={busy}
            onClick={() => void confirm(index)}
            className="mt-3 rounded-lg bg-teal-700 px-4 py-2 text-sm text-white"
          >
            Onayla ve kaydet
          </button>
        </article>
      ))}
    </div>
  )
}
