import { Moon, Search, Sun } from 'lucide-react'
import { useState } from 'react'
import { CommandPalette } from '@/components/command-palette'
import { PrintProvider } from '@/components/print-document'
import { Sidebar } from '@/components/sidebar'
import { Button } from '@/components/ui/button'
import { useTheme } from '@/hooks/use-theme'
import { NavigationProvider, useNavigation } from '@/lib/navigation'
import { AppointmentsPage } from '@/pages/AppointmentsPage'
import { DashboardPage } from '@/pages/DashboardPage'
import { PatientFilePage } from '@/pages/PatientFilePage'
import { PatientsPage } from '@/pages/PatientsPage'
import { PaymentsPage } from '@/pages/PaymentsPage'
import { ReportsPage } from '@/pages/ReportsPage'
import { SettingsPage } from '@/pages/SettingsPage'

export function AppLayout() {
  return (
    <NavigationProvider>
      <PrintProvider>
        <Shell />
      </PrintProvider>
    </NavigationProvider>
  )
}

function Shell() {
  const { view, open } = useNavigation()
  const { theme, toggleTheme } = useTheme()
  const [paletteOpen, setPaletteOpen] = useState(false)

  return (
    <div data-app-shell className="flex h-svh">
      <Sidebar current={view.page} onNavigate={(page) => open({ page })} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header data-app-chrome className="flex h-14 items-center justify-between gap-4 border-b bg-card/80 px-6">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-9 w-full max-w-md items-center gap-2 rounded-lg border bg-background px-3 text-sm text-muted-foreground hover:bg-accent"
          >
            <Search className="size-4" />
            <span className="flex-1 text-left">Nom, téléphone ou CIN</span>
            <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px] font-medium">Ctrl K</kbd>
          </button>
          <Button
            variant="outline"
            size="icon"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Activer le mode clinique' : 'Activer le mode faible luminosité'}
          >
            {theme === 'dark' ? <Sun /> : <Moon />}
          </Button>
        </header>
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
        <main className="min-h-0 flex-1 overflow-auto p-6 md:p-8">
          {view.page === 'dashboard' ? <DashboardPage /> : null}
          {view.page === 'patients' ? <PatientsPage /> : null}
          {view.page === 'patient' ? <PatientFilePage patientId={view.id} /> : null}
          {view.page === 'appointments' ? <AppointmentsPage /> : null}
          {view.page === 'payments' ? <PaymentsPage /> : null}
          {view.page === 'reports' ? <ReportsPage /> : null}
          {view.page === 'settings' ? <SettingsPage /> : null}
        </main>
      </div>
    </div>
  )
}
