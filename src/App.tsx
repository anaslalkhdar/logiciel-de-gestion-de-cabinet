import { useEffect, useState } from 'react'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { AppLayout } from '@/layouts/app-layout'
import { LoginPage } from '@/pages/LoginPage'

function DesktopApp() {
  return (
    <ThemeProvider>
      <AppLayout />
      <Toaster position="top-right" />
    </ThemeProvider>
  )
}

function WebApp() {
  const [phase, setPhase] = useState<'loading' | 'login' | 'ready'>('loading')

  useEffect(() => {
    let active = true
    void fetch('/api/auth/session', { credentials: 'include' })
      .then(async (response) => {
        const body = (await response.json()) as { authenticated?: boolean }
        if (active) {
          setPhase(body.authenticated ? 'ready' : 'login')
        }
      })
      .catch(() => {
        if (active) {
          setPhase('login')
        }
      })

    return () => {
      active = false
    }
  }, [])

  return (
    <ThemeProvider>
      {phase === 'loading' ? (
        <p className="text-muted-foreground grid min-h-screen place-items-center">Chargement…</p>
      ) : null}
      {phase === 'login' ? <LoginPage onSuccess={() => setPhase('ready')} /> : null}
      {phase === 'ready' ? <AppLayout /> : null}
      <Toaster position="top-right" />
    </ThemeProvider>
  )
}

export function App() {
  if (window.cabinet) {
    return <DesktopApp />
  }

  return <WebApp />
}
