type ErrorFields = {
  message?: unknown
  code?: unknown
  details?: unknown
}

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function collectErrorParts(err: unknown): string[] {
  const parts: string[] = []
  const seen = new Set<string>()

  function add(value: unknown) {
    const text = asTrimmedString(value)
    if (!text || seen.has(text)) return
    seen.add(text)
    parts.push(text)
  }

  if (typeof err === 'string') {
    add(err)
    return parts
  }

  if (err instanceof Error) {
    add(err.message)
  }

  if (err && typeof err === 'object') {
    const fields = err as ErrorFields
    add(fields.message)
    add(fields.code)
    add(fields.details)
  }

  return parts
}

export function formatErrorMessage(err: unknown, fallback: string): string {
  const reason = collectErrorParts(err).join(' · ')
  if (!reason) return fallback
  const prefix = fallback.replace(/[.!?]+$/u, '')
  if (reason === fallback || reason === prefix) return fallback
  return `${prefix}: ${reason}`
}
