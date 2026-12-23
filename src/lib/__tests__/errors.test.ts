import { describe, expect, it } from 'vitest'
import { formatErrorMessage } from '../errors'

describe('formatErrorMessage', () => {
  it('returns the fallback when the error has no usable reason', () => {
    expect(formatErrorMessage(null, 'PDF kaydedilemedi.')).toBe('PDF kaydedilemedi.')
    expect(formatErrorMessage({}, 'PDF kaydedilemedi.')).toBe('PDF kaydedilemedi.')
    expect(formatErrorMessage(undefined, 'PDF kaydedilemedi.')).toBe('PDF kaydedilemedi.')
  })

  it('appends Error messages to the Turkish fallback', () => {
    expect(formatErrorMessage(new Error('Failed to fetch'), 'PDF kaydedilemedi.')).toBe(
      'PDF kaydedilemedi: Failed to fetch',
    )
  })

  it('extracts PostgREST message, code, and details', () => {
    const postgrestError = {
      message: 'duplicate key value violates unique constraint',
      code: '23505',
      details: 'Key (psychologist, slot_date, slot_time)=(gulcin, 2027-01-04, 08:30) already exists.',
      hint: null,
    }
    expect(formatErrorMessage(postgrestError, 'PDF kaydedilemedi.')).toBe(
      'PDF kaydedilemedi: duplicate key value violates unique constraint · 23505 · Key (psychologist, slot_date, slot_time)=(gulcin, 2027-01-04, 08:30) already exists.',
    )
  })

  it('does not repeat the same text from Error and object fields', () => {
    const error = Object.assign(new Error('JWT expired'), { code: 'PGRST301', details: '' })
    expect(formatErrorMessage(error, 'Kayıtlar yüklenemedi.')).toBe(
      'Kayıtlar yüklenemedi: JWT expired · PGRST301',
    )
  })

  it('uses a string error as the reason', () => {
    expect(formatErrorMessage('network timeout', 'Slot boşa çekilemedi.')).toBe(
      'Slot boşa çekilemedi: network timeout',
    )
  })
})
