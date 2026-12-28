import { Calendar, CheckCircle2, CircleDollarSign, Users, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { formatNumber } from '@shared/dates'
import { formatMad } from '@shared/money'
import type { DashboardData } from '@shared/types'
import { BarChartCard } from '@/components/bar-chart-card'
import { PageHeader } from '@/components/page-header'
import { StatCard } from '@/components/stat-card'
import { Skeleton } from '@/components/ui/skeleton'
import { call, errorMessage } from '@/lib/call'
import { getCabinetApi } from '@/services/ipc'

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null)

  useEffect(() => {
    void call(getCabinetApi().dashboard.get())
      .then(setData)
      .catch((error: unknown) => toast.error(errorMessage(error, 'Tableau de bord indisponible.')))
  }, [])

  const today = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Aujourd'hui" description={today} />
      {data ? (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <StatCard label="Rendez-vous aujourd'hui" value={formatNumber(data.appointmentsToday)} icon={Calendar} />
          <StatCard
            label="Patients en attente"
            value={formatNumber(data.waitingCount)}
            hint={data.averageWaitMinutes > 0 ? `Attente moyenne ${formatNumber(data.averageWaitMinutes)} min` : 'Aucune attente en cours'}
            icon={Users}
          />
          <StatCard label="Séances aujourd'hui" value={formatNumber(data.sessionsToday)} icon={Calendar} />
          <StatCard
            label="Séances terminées"
            value={formatNumber(data.sessionsCompletedToday)}
            hint="Aujourd'hui"
            icon={CheckCircle2}
          />
          <StatCard label="Patients" value={formatNumber(data.patientCount)} icon={Users} />
          <StatCard label="Revenus du mois" value={formatMad(data.monthRevenue)} icon={Wallet} />
          <StatCard label="Montant impayé" value={formatMad(data.unpaidAmount)} icon={CircleDollarSign} />
        </section>
      ) : (
        <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 7 }, (_, index) => (
            <Skeleton key={index} className="h-28" />
          ))}
        </section>
      )}
      <section className="grid gap-4 xl:grid-cols-2">
        <BarChartCard title="Revenus par mois" data={data?.revenueByMonth ?? []} money />
        <BarChartCard title="Nombre de séances" data={data?.sessionsByMonth ?? []} />
        <BarChartCard title="Nouveaux patients" data={data?.patientsByMonth ?? []} />
        <BarChartCard title="Rendez-vous" data={data?.appointmentsByMonth ?? []} />
      </section>
    </div>
  )
}
