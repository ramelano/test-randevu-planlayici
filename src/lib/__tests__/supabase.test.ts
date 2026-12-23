import type { Session } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { isTrpSession, supabase } from '../supabase'

function sessionWithAppMetadata(
  app_metadata: Record<string, unknown> | undefined,
): Session {
  return {
    access_token: 'token',
    refresh_token: 'refresh',
    expires_in: 3600,
    token_type: 'bearer',
    user: {
      id: 'user-1',
      app_metadata: app_metadata ?? {},
      user_metadata: {},
      aud: 'authenticated',
      created_at: '2026-01-01T00:00:00.000Z',
    },
  } as Session
}

describe('isTrpSession', () => {
  it('returns true when app_metadata.app is trp', () => {
    expect(isTrpSession(sessionWithAppMetadata({ app: 'trp' }))).toBe(true)
  })

  it('returns false when app_metadata is missing, belongs to another app, or the session is null', () => {
    expect(isTrpSession(sessionWithAppMetadata({}))).toBe(false)
    expect(isTrpSession(sessionWithAppMetadata(undefined))).toBe(false)
    expect(isTrpSession(sessionWithAppMetadata({ app: 'other' }))).toBe(false)
    expect(isTrpSession(null)).toBe(false)
    expect(isTrpSession(undefined)).toBe(false)
  })
})

describe('supabase auth storage', () => {
  it("configures storageKey: 'trp-auth-token'", () => {
    expect((supabase.auth as unknown as { storageKey: string }).storageKey).toBe(
      'trp-auth-token',
    )
  })
})
