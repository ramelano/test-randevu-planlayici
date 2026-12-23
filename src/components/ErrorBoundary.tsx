import { Component, type ErrorInfo, type ReactNode } from 'react'

type Props = {
  children: ReactNode
}

type State = {
  hasError: boolean
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false }

  static getDerivedStateFromError(): State {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uygulama hatası', error, info.componentStack)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center px-4">
          <div className="w-full max-w-md rounded-2xl border border-rose-100 bg-white p-8 text-center shadow-sm">
            <h1 className="text-xl font-semibold text-slate-900">Beklenmeyen bir hata oluştu</h1>
            <p className="mt-3 text-sm text-slate-600">
              Sayfa yüklenirken bir sorun çıktı. Lütfen sayfayı yenileyin. Sorun sürerse tarayıcıyı
              kapatıp yeniden açın.
            </p>
            <button
              type="button"
              className="mt-6 rounded-lg bg-teal-700 px-4 py-2 text-sm font-medium text-white"
              onClick={() => window.location.reload()}
            >
              Sayfayı Yenile
            </button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
