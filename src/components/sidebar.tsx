import {
  BarChart3,
  Calendar,
  LayoutDashboard,
  Settings,
  Stethoscope,
  Users,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { generalPracticeSpecialty } from '@shared/labels'
import { cn } from '@/lib/utils'
import type { AppView } from '@/lib/navigation'
import { call } from '@/lib/call'
import { getCabinetApi } from '@/services/ipc'

type SectionPage = Exclude<AppView['page'], 'patient'>

const items: { page: SectionPage; label: string; icon: LucideIcon }[] = [
  { page: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { page: 'patients', label: 'Patients', icon: Users },
  { page: 'appointments', label: 'Rendez-vous', icon: Calendar },
  { page: 'payments', label: 'Paiements', icon: Wallet },
  { page: 'reports', label: 'Rapports', icon: BarChart3 },
  { page: 'settings', label: 'Paramètres', icon: Settings },
]

export function Sidebar({
  current,
  onNavigate,
}: {
  current: AppView['page']
  onNavigate: (page: SectionPage) => void
}) {
  const active = current === 'patient' ? 'patients' : current
  const [cabinetName, setCabinetName] = useState('Cabinet Médical')
  const [specialty, setSpecialty] = useState(generalPracticeSpecialty)

  useEffect(() => {
    let cancelled = false
    void call(getCabinetApi().clinical.getClinic())
      .then((profile) => {
        if (cancelled) {
          return
        }
        setCabinetName(profile.name)
        setSpecialty(profile.specialty?.trim() || generalPracticeSpecialty)
        document.title = `${profile.name} — ${profile.specialty?.trim() || generalPracticeSpecialty}`
      })
      .catch(() => {
        document.title = `Cabinet Médical — ${generalPracticeSpecialty}`
      })
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <aside
      data-app-chrome
      className="flex w-60 shrink-0 flex-col border-r bg-sidebar text-sidebar-foreground"
    >
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Stethoscope className="size-5" />
        </div>
        <div>
          <p className="text-sm font-semibold">{cabinetName}</p>
          <p className="text-xs text-muted-foreground">{specialty}</p>
        </div>
      </div>
      <nav className="flex flex-1 flex-col gap-1 px-3">
        {items.map((item) => {
          const Icon = item.icon
          const selected = active === item.page
          return (
            <button
              key={item.page}
              type="button"
              onClick={() => onNavigate(item.page)}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-left text-sm',
                selected
                  ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                  : 'text-muted-foreground hover:bg-sidebar-accent/70 hover:text-foreground',
              )}
            >
              <Icon className="size-4" />
              {item.label}
            </button>
          )
        })}
      </nav>
      <p className="px-5 py-4 text-xs text-muted-foreground">Ctrl+K ouvre la recherche</p>
    </aside>
  )
}
