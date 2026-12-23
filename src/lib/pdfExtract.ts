import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs'
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'
import { parsePdfItems } from './pdfParser'
import type { ParsedPdf, PdfTextItem, PsychologistId } from './types'

GlobalWorkerOptions.workerSrc = workerUrl

export async function parsePdfFile(
  file: File,
  psychologistHint?: PsychologistId | null,
): Promise<ParsedPdf> {
  const data = new Uint8Array(await file.arrayBuffer())
  const loadingTask = getDocument({ data, useSystemFonts: true })
  const pdf = await loadingTask.promise
  const items: PdfTextItem[] = []

  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber)
      const content = await page.getTextContent()
      for (const raw of content.items) {
        if (!('str' in raw) || !('transform' in raw)) continue
        const transform = raw.transform as number[]
        items.push({
          str: raw.str,
          x: transform[4] ?? 0,
          y: (transform[5] ?? 0) - pageNumber * 10000,
        })
      }
    }
  } finally {
    await pdf.cleanup()
    await loadingTask.destroy()
  }

  return parsePdfItems(items, psychologistHint)
}
