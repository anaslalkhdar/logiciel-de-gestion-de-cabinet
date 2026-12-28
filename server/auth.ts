import { createHmac, timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { compare } from 'bcryptjs'

const COOKIE = 'cabinet_session'

type Attempt = { count: number; resetAt: number }

const attempts = new Map<string, Attempt>()

export interface AuthConfig {
  adminName: string
  passwordHash: string
  sessionSecret: string
  sessionHours: number
}

function header(request: IncomingMessage, name: string): string {
  const value = request.headers[name]
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

export function clientAddress(request: IncomingMessage): string {
  const peer = request.socket.remoteAddress ?? ''
  const local = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1'
  if (local) {
    const forwarded = header(request, 'x-real-ip').trim()
    if (forwarded) {
      return forwarded.slice(0, 80)
    }
  }

  return peer || 'inconnu'
}

function secureCookie(request: IncomingMessage): boolean {
  if (process.env.COOKIE_SECURE === '1') {
    return true
  }

  return header(request, 'x-forwarded-proto').split(',')[0]?.trim() === 'https'
}

function sign(value: string, secret: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url')
}

function readCookie(request: IncomingMessage, name: string): string | null {
  const raw = header(request, 'cookie')
  if (!raw) {
    return null
  }

  for (const part of raw.split(';')) {
    const separator = part.indexOf('=')
    if (separator === -1) {
      continue
    }

    if (part.slice(0, separator).trim() === name) {
      return decodeURIComponent(part.slice(separator + 1).trim())
    }
  }

  return null
}

export function isAuthenticated(request: IncomingMessage, config: AuthConfig): boolean {
  const token = readCookie(request, COOKIE)
  if (!token) {
    return false
  }

  const separator = token.lastIndexOf('.')
  if (separator <= 0) {
    return false
  }

  const payload = token.slice(0, separator)
  const signature = token.slice(separator + 1)
  const expected = sign(payload, config.sessionSecret)
  const left = Buffer.from(signature)
  const right = Buffer.from(expected)
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return false
  }

  try {
    const body = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      name?: unknown
      exp?: unknown
    }
    return (
      body.name === config.adminName &&
      typeof body.exp === 'number' &&
      body.exp > Date.now()
    )
  } catch {
    return false
  }
}

function setSessionCookie(response: ServerResponse, request: IncomingMessage, config: AuthConfig): void {
  const exp = Date.now() + config.sessionHours * 60 * 60 * 1000
  const payload = Buffer.from(JSON.stringify({ name: config.adminName, exp })).toString('base64url')
  const token = `${payload}.${sign(payload, config.sessionSecret)}`
  const maxAge = config.sessionHours * 60 * 60
  const secure = secureCookie(request) ? '; Secure' : ''
  response.setHeader(
    'Set-Cookie',
    `${COOKIE}=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}${secure}`,
  )
}

export function clearSessionCookie(response: ServerResponse, request: IncomingMessage): void {
  const secure = secureCookie(request) ? '; Secure' : ''
  response.setHeader(
    'Set-Cookie',
    `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`,
  )
}

function tooManyAttempts(address: string): boolean {
  const now = Date.now()
  const current = attempts.get(address)
  if (!current || current.resetAt <= now) {
    return false
  }

  return current.count >= 8
}

function recordFailure(address: string): void {
  const now = Date.now()
  const current = attempts.get(address)
  if (!current || current.resetAt <= now) {
    attempts.set(address, { count: 1, resetAt: now + 15 * 60 * 1000 })
    return
  }

  current.count += 1
}

function clearFailures(address: string): void {
  attempts.delete(address)
}

export async function login(
  request: IncomingMessage,
  response: ServerResponse,
  config: AuthConfig,
  name: string,
  password: string,
): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const address = clientAddress(request)
  if (tooManyAttempts(address)) {
    return {
      ok: false,
      status: 429,
      error: 'Trop de tentatives. Réessayez dans quelques minutes.',
    }
  }

  const trimmed = name.trim()
  const passwordOk =
    password.length > 0 && password.length <= 200
      ? await compare(password, config.passwordHash)
      : false
  const nameOk = trimmed.toLocaleLowerCase('fr') === config.adminName.trim().toLocaleLowerCase('fr')

  if (!nameOk || !passwordOk) {
    recordFailure(address)
    return { ok: false, status: 401, error: 'Nom ou mot de passe incorrect.' }
  }

  clearFailures(address)
  setSessionCookie(response, request, config)
  return { ok: true }
}
