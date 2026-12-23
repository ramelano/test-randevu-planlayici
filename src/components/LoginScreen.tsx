import { useState, type FormEvent } from 'react'
import { isTrpSession, supabase, usernameToEmail } from '../lib/supabase'

export function LoginScreen() {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setLoading(true)
    const email = usernameToEmail(username)
    const { data, error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    if (signInError) {
      setLoading(false)
      setError('Giriş başarısız. Kullanıcı adı veya şifreyi kontrol edin.')
      return
    }
    if (!isTrpSession(data.session)) {
      await supabase.auth.signOut({ scope: 'local' })
      setLoading(false)
      setError('Bu hesap Test Randevu Planlayıcı yetkisine sahip değil.')
      return
    }
    setLoading(false)
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form
        onSubmit={onSubmit}
        className="w-full max-w-md rounded-2xl border border-teal-100 bg-white p-8 shadow-sm"
      >
        <p className="text-sm font-medium tracking-wide text-teal-700">Çocuk ve Ergen Psikiyatri</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Test Randevu Planlayıcı</h1>
        <p className="mt-2 text-sm text-slate-600">
          Çocuk ve Ergen Psikiyatri Test Randevu Planlama
        </p>

        <label className="mt-6 block text-sm font-medium text-slate-700" htmlFor="username">
          Kullanıcı adı
        </label>
        <input
          id="username"
          autoComplete="username"
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-teal-600"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          required
        />

        <label className="mt-4 block text-sm font-medium text-slate-700" htmlFor="password">
          Şifre
        </label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 outline-none focus:border-teal-600"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />

        {error ? <p className="mt-3 text-sm text-rose-700">{error}</p> : null}

        <button
          type="submit"
          disabled={loading}
          className="mt-6 w-full rounded-lg bg-teal-700 px-4 py-2.5 font-medium text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {loading ? 'Giriş yapılıyor…' : 'Giriş Yap'}
        </button>
      </form>
    </div>
  )
}
