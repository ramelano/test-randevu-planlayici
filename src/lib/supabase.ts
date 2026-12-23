import { createClient, type Session } from '@supabase/supabase-js'

const FALLBACK_URL = 'https://yymxcgiiqekawnghnand.supabase.co'
const FALLBACK_KEY = 'sb_publishable_N-fmNpjsNl5kKPzmqHhB9A_fqo7XMIp'

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || FALLBACK_URL
export const supabasePublishableKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || FALLBACK_KEY

export const supabase = createClient(supabaseUrl, supabasePublishableKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    storage: typeof window === 'undefined' ? undefined : window.localStorage,
    storageKey: 'trp-auth-token',
  },
})

export function isTrpSession(session: Session | null | undefined): boolean {
  return Boolean(session?.user?.app_metadata?.app === 'trp')
}

export function usernameToEmail(username: string): string {
  const trimmed = username.trim()
  if (trimmed.includes('@')) return trimmed
  return `${trimmed.toLowerCase()}@trp.local`
}
