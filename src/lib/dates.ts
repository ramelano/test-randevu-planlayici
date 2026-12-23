const MONTHS_TR = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
]

const DAYS_TR = [
  'Pazar',
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
]

export function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m ?? 1) - 1, d ?? 1)
}

export function todayIso(now: Date = new Date()): string {
  return toIsoDate(now)
}

export function addDaysIso(iso: string, days: number): string {
  const date = parseIsoDate(iso)
  date.setDate(date.getDate() + days)
  return toIsoDate(date)
}

export function addMonthsIso(iso: string, months: number): string {
  const date = parseIsoDate(iso)
  const day = date.getDate()
  date.setMonth(date.getMonth() + months)
  if (date.getDate() < day) {
    date.setDate(0)
  }
  return toIsoDate(date)
}

export function minStartDate(today: string = todayIso()): string {
  return addDaysIso(today, 11)
}

export function weekdayIndex(iso: string): number {
  return parseIsoDate(iso).getDay()
}

export function isWeekend(iso: string): boolean {
  const day = weekdayIndex(iso)
  return day === 0 || day === 6
}

export function isFriday(iso: string): boolean {
  return weekdayIndex(iso) === 5
}

export function isTuesday(iso: string): boolean {
  return weekdayIndex(iso) === 2
}

export function isWednesday(iso: string): boolean {
  return weekdayIndex(iso) === 3
}

export function formatTurkishDate(iso: string): string {
  const date = parseIsoDate(iso)
  return `${date.getDate()} ${MONTHS_TR[date.getMonth()]} ${date.getFullYear()} ${DAYS_TR[date.getDay()]}`
}

export function formatTurkishShort(iso: string): string {
  const date = parseIsoDate(iso)
  return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}.${date.getFullYear()}`
}

export function formatTurkishWeekday(iso: string): string {
  return DAYS_TR[parseIsoDate(iso).getDay()] ?? ''
}

export function formatTurkishDayMonth(iso: string): string {
  const date = parseIsoDate(iso)
  return `${date.getDate()} ${MONTHS_TR[date.getMonth()]}`
}

export function formatTurkishWeekRange(weekStart: string): string {
  const weekEnd = addDaysIso(weekStart, 4)
  const start = parseIsoDate(weekStart)
  const end = parseIsoDate(weekEnd)
  if (start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear()) {
    return `${start.getDate()}–${end.getDate()} ${MONTHS_TR[start.getMonth()]} ${start.getFullYear()}`
  }
  if (start.getFullYear() === end.getFullYear()) {
    return `${start.getDate()} ${MONTHS_TR[start.getMonth()]} – ${end.getDate()} ${MONTHS_TR[end.getMonth()]} ${start.getFullYear()}`
  }
  return `${start.getDate()} ${MONTHS_TR[start.getMonth()]} ${start.getFullYear()} – ${end.getDate()} ${MONTHS_TR[end.getMonth()]} ${end.getFullYear()}`
}

export function mondayOfWeek(iso: string): string {
  const date = parseIsoDate(iso)
  const day = date.getDay()
  const diff = day === 0 ? -6 : 1 - day
  date.setDate(date.getDate() + diff)
  return toIsoDate(date)
}

export function compareIso(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

export function eachDate(from: string, to: string): string[] {
  const dates: string[] = []
  let cursor = from
  while (cursor <= to) {
    dates.push(cursor)
    cursor = addDaysIso(cursor, 1)
  }
  return dates
}

export function parseTrDate(value: string): string | null {
  const match = value.trim().match(/^(\d{2})\.(\d{2})\.(\d{4})/)
  if (!match) return null
  return `${match[3]}-${match[2]}-${match[1]}`
}

export function normalizeTime(value: string): string | null {
  const match = value.trim().match(/^(\d{1,2}):(\d{2})$/)
  if (!match) return null
  const hour = Number(match[1])
  const minute = Number(match[2])
  if (hour > 23 || minute > 59) return null
  return `${pad2(hour)}:${pad2(minute)}`
}

export function formatTimestampTr(iso: string | null | undefined): string {
  if (!iso) return 'Henüz yok'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Henüz yok'
  return `${pad2(date.getDate())}.${pad2(date.getMonth() + 1)}.${date.getFullYear()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}
