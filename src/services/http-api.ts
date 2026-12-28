import type { CabinetApi } from '@shared/api'
import type { IpcResult } from '@shared/ipc'

async function request<T>(path: string, body?: unknown): Promise<IpcResult<T>> {
  let response: Response
  try {
    response = await fetch(path, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    })
  } catch {
    return { ok: false, error: 'Le serveur est injoignable.' }
  }

  if (response.status === 401) {
    window.location.assign('/')
    return { ok: false, error: 'Connexion requise.' }
  }

  try {
    return (await response.json()) as IpcResult<T>
  } catch {
    return { ok: false, error: 'Réponse invalide du serveur.' }
  }
}

async function downloadDatabaseCopy(): Promise<
  IpcResult<{ cancelled: boolean; filePath: string | null; loggedOut: boolean }>
> {
  let response: Response
  try {
    response = await fetch('/api/backup', { credentials: 'include' })
  } catch {
    return { ok: false, error: 'Le serveur est injoignable.' }
  }

  if (response.status === 401) {
    window.location.assign('/')
    return { ok: false, error: 'Connexion requise.' }
  }

  if (!response.ok) {
    try {
      return (await response.json()) as IpcResult<{
        cancelled: boolean
        filePath: string | null
        loggedOut: boolean
      }>
    } catch {
      return { ok: false, error: 'Sauvegarde impossible.' }
    }
  }

  const blob = await response.blob()
  const name = filenameFrom(response.headers.get('content-disposition'))
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
  return { ok: true, data: { cancelled: false, filePath: name, loggedOut: false } }
}

function filenameFrom(header: string | null): string {
  const match = header?.match(/filename="([^"]+)"/)
  return match?.[1] ?? 'cabinet-medical.sql'
}

export async function restoreSqlBackup(sql: string): Promise<void> {
  const response = await fetch('/api/backup/restore', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/sql; charset=utf-8' },
    body: sql,
  })

  if (response.status === 401) {
    window.location.assign('/')
    throw new Error('Connexion requise.')
  }

  const payload = (await response.json()) as IpcResult<unknown>
  if (!payload.ok) {
    throw new Error(payload.error)
  }
}

export async function logoutWeb(): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
  window.location.assign('/')
}

export const httpApi: CabinetApi = {
  health: {
    check: () => request('/api/health'),
  },
  patients: {
    list: (query) => request('/api/patients/list', { query }),
    get: (id) => request('/api/patients/get', { id }),
    create: (input) => request('/api/patients/create', input),
    update: (input) => request('/api/patients/update', input),
    delete: (id) => request('/api/patients/delete', { id }),
  },
  sessions: {
    list: (input) => request('/api/sessions/list', input),
    createProgram: (input) => request('/api/sessions/program', input),
    update: (input) => request('/api/sessions/update', input),
    delete: (id) => request('/api/sessions/delete', { id }),
  },
  payments: {
    list: () => request('/api/payments/list'),
    summary: () => request('/api/payments/summary'),
    create: (input) => request('/api/payments/create', input),
    update: (input) => request('/api/payments/update', input),
    refund: (input) => request('/api/payments/refund', input),
    delete: (id) => request('/api/payments/delete', { id }),
  },
  appointments: {
    list: (input) => request('/api/appointments/list', input),
    create: (input) => request('/api/appointments/create', input),
    update: (input) => request('/api/appointments/update', input),
    callNext: (date) => request('/api/appointments/call-next', { date }),
  },
  clinical: {
    addVital: (input) => request('/api/clinical/vital', input),
    saveConsultation: (input) => request('/api/clinical/consultation', input),
    saveCertificate: (input) => request('/api/clinical/certificate', input),
    getClinic: () => request('/api/clinical/clinic'),
    saveClinic: (input) => request('/api/clinical/clinic/save', input),
  },
  dashboard: {
    get: () => request('/api/dashboard'),
  },
  reports: {
    get: (input) => request('/api/reports', input),
  },
  backup: {
    create: () => downloadDatabaseCopy(),
    exportAll: () => downloadDatabaseCopy(),
    restore: async () => ({
      ok: false,
      error: 'Choisissez un fichier SQL depuis Paramètres.',
    }),
  },
}
