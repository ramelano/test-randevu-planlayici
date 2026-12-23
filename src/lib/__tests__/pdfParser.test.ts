import { describe, expect, it } from 'vitest'
import {
  detectPsychologist,
  detectTestType,
  groupTextItems,
  parseEnlilLines,
  parseEnlilRow,
} from '../pdfParser'

const HEADER = 'PSİKOLOG GÜLÇİN NALTEKİN  Çocuk İzlem Polikliniği'

function fakeRow(parts: {
  date?: string
  start?: string
  end?: string
  fileNo?: string
  patient?: string
  gender?: string
  note?: string
}): string {
  return [
    `${parts.date ?? '04.01.2027'} 0`,
    parts.start ?? '08:30',
    parts.end ?? '09:00',
    'MUAYENE',
    parts.fileNo ?? 'DN-0001',
    parts.patient ?? 'ANONIM KAYIT',
    parts.gender ?? 'K',
    'Otomasyon',
    parts.note ?? '',
  ].join(' ')
}

describe('Enlil PDF parser', () => {
  it('detects psychologists with Turkish case and diacritics', () => {
    expect(detectPsychologist('PSİKOLOG GÜLÇİN NALTEKİN')).toBe('gulcin')
    expect(detectPsychologist('psikolog meryem sunay')).toBe('meryem')
    expect(detectPsychologist('PSİKOLOG KÜBRA ARSLAN TEDİKOĞLU')).toBe('kubra')
    expect(detectPsychologist('PSIKOLOG EVRIM UNEL')).toBe('evrim')
  })

  it('groups text items by Y and sorts left to right', () => {
    const lines = groupTextItems(
      [
        { str: '09:00', x: 80, y: 500 },
        { str: '04.01.2027', x: 10, y: 501.5 },
        { str: 'MUAYENE', x: 140, y: 499 },
        { str: 'KAPALI KKJ', x: 400, y: 500.2 },
      ],
      3.5,
    )
    expect(lines[0]).toBe('04.01.2027 09:00 MUAYENE KAPALI KKJ')
  })

  it('parses blocked and booked synthetic rows without PII fields', () => {
    const lines = [
      HEADER,
      fakeRow({ start: '08:30', note: 'KAPALI KKJ' }),
      fakeRow({ start: '09:00', note: 'İZİNN' }),
      fakeRow({ start: '09:30', note: 'WISC-RDR' }),
      fakeRow({ start: '10:00', note: 'WISC4' }),
      fakeRow({ start: '10:30', note: 'ETKİLEŞİM' }),
      fakeRow({ start: '11:00', note: 'CPT' }),
      fakeRow({ start: '13:15', note: 'STANFORD' }),
      fakeRow({ start: '13:45', note: 'AGTE' }),
    ]

    const parsed = parseEnlilLines(lines)
    expect(parsed.psychologist).toBe('gulcin')
    expect(parsed.slots).toHaveLength(8)
    expect(parsed.slots[0]).toMatchObject({
      slot_date: '2027-01-04',
      slot_time: '08:30',
      status: 'blocked',
      block_reason: 'KAPALI',
    })
    expect(parsed.slots[1]).toMatchObject({ status: 'blocked', block_reason: 'İZİN' })
    expect(parsed.slots[2]).toMatchObject({ status: 'booked', test_type: 'WISC-R' })
    expect(parsed.slots[3]).toMatchObject({ status: 'booked', test_type: 'WISC-IV' })
    expect(parsed.slots[4]).toMatchObject({ status: 'blocked', block_reason: 'ETKİLEŞİM' })
    expect(parsed.slots[5]).toMatchObject({ test_type: 'CPT' })
    expect(parsed.slots[6]).toMatchObject({ test_type: 'Stanford-Binet' })
    expect(parsed.slots[7]).toMatchObject({ test_type: 'AGTE' })

    const json = JSON.stringify(parsed)
    expect(json).not.toMatch(/ANONIM|KAYIT|DN-0001|hasta|patient|cinsiyet|gender|dosya/i)
    for (const slot of parsed.slots) {
      expect(Object.keys(slot).sort()).toEqual(
        ['block_reason', 'slot_date', 'slot_time', 'status', 'test_type'].sort(),
      )
    }
  })

  it('normalizes start times and ignores header-only lines', () => {
    const row = parseEnlilRow(fakeRow({ start: '8:30', note: 'KAPALI KK' }), 'meryem')
    expect(row?.slot_time).toBe('08:30')
    expect(parseEnlilRow('PSİKOLOG MERYEM SUNAY', 'meryem')).toBeNull()
  })
})

describe('Enlil test classifier typos and fallbacks', () => {
  it('classifies by the primary test before fallback phrases', () => {
    expect(detectTestType('STANFOARD ALAMAZSA AGTE DR NOT')).toBe('Stanford-Binet')
    expect(detectTestType('STANFOR DR NOT (YAPILAMAZSA AGTE)')).toBe('Stanford-Binet')
    expect(detectTestType('WISCR ALAMAZSA AGTE DR NOT')).toBe('WISC-R')
    expect(detectTestType('WİSC-R DR NOT (KARŞIKLIK SAĞLANAMAZSA AGTE)')).toBe('WISC-R')
    expect(detectTestType('WISCR ALAMAZSA STANFAORD DR NOT')).toBe('WISC-R')
    expect(detectTestType('AGTE YAPILMAZSA WISCR')).toBe('AGTE')
    expect(detectTestType('CPT TAMAMLANMAZSA AGTE')).toBe('CPT')
  })

  it('recognizes WISC-R typo variants', () => {
    for (const note of [
      'WISC-R',
      'WISCR',
      'WISC R',
      'WISC-RDR',
      'WSKR',
      'WİSCAR',
      'WISCAR',
      'VİSCAR',
      'VISCAR',
      'WİSCAN',
      'WISCAN',
    ]) {
      expect(detectTestType(`${note} DR NOT`)).toBe('WISC-R')
    }
  })

  it('recognizes Stanford-Binet typo variants', () => {
    for (const note of [
      'STANFORD',
      'STANFORT',
      'STANFOARD',
      'STANFOARAD',
      'STANDFOARD',
      'SANFOARD',
      'SATNFOARD',
      'STANFOR',
      'STANFAORD',
      'BİNET',
      'BINET',
      'BİNT',
      'BINT',
    ]) {
      expect(detectTestType(`${note} DR NOT`)).toBe('Stanford-Binet')
    }
  })

  it('recognizes WISC-IV variants and single-line WISC-R + CPT notes', () => {
    for (const note of ['WISC-IV', 'WISC IV', 'WISC4', 'WISC 4', 'WİSC4', 'WİSC 4']) {
      expect(detectTestType(`${note} DR NOT`)).toBe('WISC-IV')
    }
    expect(detectTestType('WİSC-R + CPT DR NOT')).toBe('WISC-R')
  })
})
