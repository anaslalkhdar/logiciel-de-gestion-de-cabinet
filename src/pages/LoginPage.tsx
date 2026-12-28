import { useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'

export function LoginPage({ onSuccess }: { onSuccess: () => void }) {
  const [name, setName] = useState('')
  const [password, setPassword] = useState('')
  const [pending, setPending] = useState(false)

  const submit = async () => {
    setPending(true)
    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, password }),
      })
      const body = (await response.json()) as { ok: boolean; error?: string }
      if (!response.ok || !body.ok) {
        toast.error(body.error ?? 'Connexion impossible.')
        return
      }
      onSuccess()
    } catch {
      toast.error('Le serveur est injoignable.')
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="grid min-h-screen place-items-center p-6">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Cabinet de médecine générale</CardTitle>
          <CardDescription>Connectez-vous pour accéder aux dossiers.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <Input
              autoComplete="username"
              placeholder="Nom"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Input
              type="password"
              autoComplete="current-password"
              placeholder="Mot de passe"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <Button type="submit" disabled={pending}>
              {pending ? 'Connexion…' : 'Entrer'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </main>
  )
}
