import { useCallback, useEffect, useState } from 'react'
import { CalendarTab } from './components/CalendarTab'
import { FindTab } from './components/FindTab'
import { LoginScreen } from './components/LoginScreen'
import { PdfTab } from './components/PdfTab'
import { fetchSlots, fetchUploads } from './lib/api'
import { formatErrorMessage } from './lib/errors'
import { supabase } from './lib/supabase'
import type { SlotRecord, UploadRecord } from './lib/types'

type Tab = 'find' | 'calendar' | 'pdf'

export default function App() {
  const [ready, setReady] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const [tab, setTab] = useState<Tab>('find')
  const [slots, setSlots] = useState<SlotRecord[]>([])
  const [uploads, setUploads] = useState<UploadRecord[]>([])
  const [error, setError] = useState('')

  const reload = useCallback(async () => {
    const [nextSlots, nextUploads] = await Promise.all([fetchSlots(), fetchUploads()])
    setSlots(nextSlots)
    setUploads(nextUploads)
  }, [])

  useEffect(() => {
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSignedIn(Boolean(data.session))
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session))
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!signedIn) return
    reload().catch((caught) =>
      setError(formatErrorMessage(caught, 'Kayıtlar yüklenemedi. Yetkinizi kontrol edin.')),
    )
  }, [signedIn, reload])

  if (!ready) {
    return <div className="p-8 text-sm text-slate-600">Yükleniyor…</div>
  }

  if (!signedIn) {
    return <LoginScreen />
  }

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-teal-700">
              Çocuk ve Ergen Psikiyatri Test Randevu Planlama
            </p>
            <h1 className="text-xl font-semibold">Test Randevu Planlayıcı</h1>
          </div>
          <button
            type="button"
            className="rounded-lg bg-slate-100 px-3 py-2 text-sm"
            onClick={() => void supabase.auth.signOut()}
          >
            Çıkış Yap
          </button>
        </div>
        <nav className="mx-auto flex max-w-7xl gap-2 px-4 pb-3">
          {(
            [
              ['find', 'Randevu Bul'],
              ['calendar', 'Takvim'],
              ['pdf', 'PDF Güncelle'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-full px-4 py-1.5 text-sm ${tab === id ? 'bg-teal-700 text-white' : 'bg-slate-100'}`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-5">
        {error ? <p className="mb-3 text-sm text-rose-700">{error}</p> : null}
        {tab === 'find' ? <FindTab slots={slots} uploads={uploads} onChanged={reload} /> : null}
        {tab === 'calendar' ? <CalendarTab slots={slots} onChanged={reload} /> : null}
        {tab === 'pdf' ? <PdfTab slots={slots} onChanged={reload} /> : null}
      </main>
    </div>
  )
}
