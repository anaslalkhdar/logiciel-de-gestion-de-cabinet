import type { MonthPoint } from '@shared/types'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatMad } from '@shared/money'

export function BarChartCard({
  title,
  data,
  money = false,
  emptyLabel = 'Aucune donnée sur cette période.',
}: {
  title: string
  data: MonthPoint[]
  money?: boolean
  emptyLabel?: string
}) {
  const hasValue = data.some((point) => point.value !== 0)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="h-64">
        {hasValue ? (
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="label" tick={{ fontSize: 12 }} stroke="var(--muted-foreground)" />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 12 }}
              stroke="var(--muted-foreground)"
              width={48}
            />
            <Tooltip
              formatter={(value) => {
                const amount = typeof value === 'number' ? value : Number(value ?? 0)
                return money ? formatMad(amount) : amount
              }}
              labelFormatter={(label) => String(label)}
            />
            <Bar dataKey="value" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
        ) : (
          <p className="flex h-full items-center text-sm text-muted-foreground">{emptyLabel}</p>
        )}
      </CardContent>
    </Card>
  )
}
