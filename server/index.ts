import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import path from 'node:path'
import { PrismaClient } from '@prisma/client'
import { bindPrisma, disconnectPrisma } from '../electron/database/registry'
import { AppError } from '../electron/errors'
import {
  callNextPatient,
  createAppointment,
  listAppointments,
  updateAppointment,
} from '../electron/services/appointment.service'
import {
  createCertificate,
  createConsultation,
  createVital,
  getClinicProfile,
  saveClinicProfile,
} from '../electron/services/clinical.service'
import { getDashboard } from '../electron/services/dashboard.service'
import { getHealthStatus } from '../electron/services/health.service'
import {
  createPatient,
  deletePatient,
  getPatientFile,
  listPatients,
  updatePatient,
} from '../electron/services/patient.service'
import {
  createPayment,
  deletePayment,
  getPaymentSummary,
  listPayments,
  refundPayment,
  updatePayment,
} from '../electron/services/payment.service'
import { getReport } from '../electron/services/report.service'
import {
  createSessionProgram,
  deleteSession,
  listSessions,
  updateSession,
} from '../electron/services/session.service'
import { clearSessionCookie, isAuthenticated, login, type AuthConfig } from './auth'
import { dumpDatabase, restoreDatabase } from './backup'

const webRoot = path.resolve(process.env.WEB_ROOT ?? path.join(process.cwd(), 'out', 'web'))
const maxJsonBytes = 1024 * 1024
const maxRestoreBytes = 32 * 1024 * 1024

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Variable manquante : ${name}`)
  }

  return value
}

function loadConfig(): AuthConfig {
  const hours = Number(process.env.SESSION_HOURS ?? '12')
  return {
    adminName: requiredEnv('ADMIN_NAME'),
    passwordHash: requiredEnv('ADMIN_PASSWORD_HASH'),
    sessionSecret: requiredEnv('SESSION_SECRET'),
    sessionHours: Number.isFinite(hours) ? Math.min(24 * 14, Math.max(1, hours)) : 12,
  }
}

async function connectDatabase(): Promise<void> {
  const client = new PrismaClient()
  bindPrisma(client)
  await client.$queryRaw`SELECT 1`
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
  })
  response.end(payload)
}

function readBody(request: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    request.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        reject(new AppError('Requête trop volumineuse.'))
        request.destroy()
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => resolve(Buffer.concat(chunks)))
    request.on('error', reject)
  })
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const raw = await readBody(request, maxJsonBytes)
  if (raw.length === 0) {
    return {}
  }

  try {
    return JSON.parse(raw.toString('utf8')) as unknown
  } catch {
    throw new AppError('Données invalides.')
  }
}

function recordId(body: unknown): string {
  if (!body || typeof body !== 'object' || !('id' in body) || typeof body.id !== 'string') {
    throw new AppError('Identifiant manquant.')
  }

  return body.id
}

const routes: Record<string, (body: unknown) => Promise<unknown>> = {
  '/api/health': () => getHealthStatus(),
  '/api/patients/list': (body) => listPatients(body),
  '/api/patients/get': async (body) => getPatientFile(recordId(body)),
  '/api/patients/create': (body) => createPatient(body),
  '/api/patients/update': (body) => updatePatient(body),
  '/api/patients/delete': async (body) => deletePatient(recordId(body)),
  '/api/sessions/list': (body) => listSessions(body),
  '/api/sessions/program': (body) => createSessionProgram(body),
  '/api/sessions/update': (body) => updateSession(body),
  '/api/sessions/delete': async (body) => deleteSession(recordId(body)),
  '/api/payments/list': () => listPayments(),
  '/api/payments/summary': () => getPaymentSummary(),
  '/api/payments/create': (body) => createPayment(body),
  '/api/payments/update': (body) => updatePayment(body),
  '/api/payments/refund': (body) => refundPayment(body),
  '/api/payments/delete': async (body) => deletePayment(recordId(body)),
  '/api/appointments/list': (body) => listAppointments(body),
  '/api/appointments/create': (body) => createAppointment(body),
  '/api/appointments/update': (body) => updateAppointment(body),
  '/api/appointments/call-next': (body) => callNextPatient(body),
  '/api/clinical/vital': (body) => createVital(body),
  '/api/clinical/consultation': (body) => createConsultation(body),
  '/api/clinical/certificate': (body) => createCertificate(body),
  '/api/clinical/clinic': () => getClinicProfile(),
  '/api/clinical/clinic/save': (body) => saveClinicProfile(body),
  '/api/dashboard': () => getDashboard(),
  '/api/reports': (body) => getReport(body),
}

function contentType(filePath: string): string {
  switch (path.extname(filePath)) {
    case '.html':
      return 'text/html; charset=utf-8'
    case '.js':
      return 'text/javascript; charset=utf-8'
    case '.css':
      return 'text/css; charset=utf-8'
    case '.svg':
      return 'image/svg+xml'
    case '.json':
      return 'application/json; charset=utf-8'
    case '.woff2':
      return 'font/woff2'
    case '.png':
      return 'image/png'
    case '.webp':
      return 'image/webp'
    default:
      return 'application/octet-stream'
  }
}

function sendFile(response: ServerResponse, filePath: string): void {
  const stat = statSync(filePath)
  const cache = filePath.includes(`${path.sep}assets${path.sep}`)
    ? 'public, max-age=31536000, immutable'
    : 'no-cache'
  response.writeHead(200, {
    'content-type': contentType(filePath),
    'content-length': stat.size,
    'cache-control': cache,
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'no-referrer',
    'content-security-policy':
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  })
  createReadStream(filePath).pipe(response)
}

function serveWeb(response: ServerResponse, url: URL): void {
  const requested = url.pathname === '/' ? '/index.html' : decodeURIComponent(url.pathname)
  const candidate = path.resolve(webRoot, `.${requested}`)
  const inside = candidate.startsWith(webRoot + path.sep) || candidate === path.join(webRoot, 'index.html')
  if (inside && existsSync(candidate) && statSync(candidate).isFile()) {
    sendFile(response, candidate)
    return
  }

  if (path.extname(requested)) {
    sendJson(response, 404, { ok: false, error: 'Fichier introuvable.' })
    return
  }

  const index = path.join(webRoot, 'index.html')
  if (!existsSync(index)) {
    sendJson(response, 503, { ok: false, error: 'Interface non construite.' })
    return
  }

  sendFile(response, index)
}

async function handle(request: IncomingMessage, response: ServerResponse, config: AuthConfig): Promise<void> {
  const url = new URL(request.url ?? '/', 'http://127.0.0.1')
  const method = request.method ?? 'GET'

  if (method === 'GET' && url.pathname === '/api/ready') {
    sendJson(response, 200, { ok: true })
    return
  }

  if (url.pathname === '/api/auth/session' && method === 'GET') {
    sendJson(response, 200, {
      authenticated: isAuthenticated(request, config),
      name: isAuthenticated(request, config) ? config.adminName : null,
    })
    return
  }

  if (url.pathname === '/api/auth/login' && method === 'POST') {
    const body = await readJson(request)
    const name = body && typeof body === 'object' && 'name' in body && typeof body.name === 'string' ? body.name : ''
    const password =
      body && typeof body === 'object' && 'password' in body && typeof body.password === 'string'
        ? body.password
        : ''
    const result = await login(request, response, config, name, password)
    if (!result.ok) {
      sendJson(response, result.status, { ok: false, error: result.error })
      return
    }
    sendJson(response, 200, { ok: true, data: { name: config.adminName } })
    return
  }

  if (url.pathname === '/api/auth/logout' && method === 'POST') {
    clearSessionCookie(response, request)
    sendJson(response, 200, { ok: true, data: null })
    return
  }

  if (url.pathname.startsWith('/api/')) {
    if (!isAuthenticated(request, config)) {
      sendJson(response, 401, { ok: false, error: 'Connexion requise.' })
      return
    }

    if (method === 'GET' && url.pathname === '/api/backup') {
      const dump = await dumpDatabase()
      const stamp = new Date().toISOString().slice(0, 10)
      response.writeHead(200, {
        'content-type': 'application/sql; charset=utf-8',
        'content-disposition': `attachment; filename="cabinet-medical-${stamp}.sql"`,
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      })
      response.end(dump)
      return
    }

    if (method === 'POST' && url.pathname === '/api/backup/restore') {
      const sql = await readBody(request, maxRestoreBytes)
      await restoreDatabase(sql, connectDatabase)
      sendJson(response, 200, {
        ok: true,
        data: { cancelled: false, filePath: null, loggedOut: false },
      })
      return
    }

    if (method !== 'POST') {
      sendJson(response, 404, { ok: false, error: 'Adresse inconnue.' })
      return
    }

    const handler = routes[url.pathname]
    if (!handler) {
      sendJson(response, 404, { ok: false, error: 'Adresse inconnue.' })
      return
    }

    const data = await handler(await readJson(request))
    sendJson(response, 200, { ok: true, data })
    return
  }

  if (method !== 'GET' && method !== 'HEAD') {
    sendJson(response, 405, { ok: false, error: 'Méthode refusée.' })
    return
  }

  serveWeb(response, url)
}

async function main(): Promise<void> {
  const config = loadConfig()
  await connectDatabase()
  const host = process.env.HOST ?? '127.0.0.1'
  const port = Number(process.env.PORT ?? '4180')
  const server = createServer((request, response) => {
    void handle(request, response, config).catch((error: unknown) => {
      if (error instanceof AppError) {
        sendJson(response, 400, { ok: false, error: error.message })
        return
      }

      console.error('[server]', error)
      if (!response.headersSent) {
        sendJson(response, 500, { ok: false, error: 'Une erreur inattendue est survenue.' })
      } else {
        response.end()
      }
    })
  })

  server.listen(port, host, () => {
    console.log(`[server] http://${host}:${port}`)
  })

  const shutdown = () => {
    server.close(() => {
      void disconnectPrisma().finally(() => process.exit(0))
    })
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

void main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
