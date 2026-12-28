import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'

export type AppView =
  | { page: 'dashboard' }
  | { page: 'patients' }
  | { page: 'patient'; id: string }
  | { page: 'appointments' }
  | { page: 'payments' }
  | { page: 'reports' }
  | { page: 'settings' }

export type CabinetIntent = 'create-patient' | 'create-appointment' | 'collect-payment'

interface NavigationValue {
  view: AppView
  intent: CabinetIntent | null
  open: (view: AppView, intent?: CabinetIntent) => void
  clearIntent: () => void
}

const NavigationContext = createContext<NavigationValue | null>(null)

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<AppView>({ page: 'dashboard' })
  const [intent, setIntent] = useState<CabinetIntent | null>(null)
  const open = useCallback((next: AppView, nextIntent?: CabinetIntent) => {
    setView(next)
    setIntent(nextIntent ?? null)
  }, [])
  const clearIntent = useCallback(() => setIntent(null), [])

  return (
    <NavigationContext.Provider value={{ view, intent, open, clearIntent }}>
      {children}
    </NavigationContext.Provider>
  )
}

export function useNavigation(): NavigationValue {
  const value = useContext(NavigationContext)
  if (!value) {
    throw new Error('La navigation est indisponible.')
  }

  return value
}
