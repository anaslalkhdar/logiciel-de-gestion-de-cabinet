import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { app } from 'electron'
import type { PrismaClient } from '@prisma/client'
import { bindPrisma, disconnectPrisma as disconnectBoundPrisma, flushDatabase } from './registry'

const nodeRequire = createRequire(__filename)
let prisma: PrismaClient | null = null
let resolverInstalled = false

function installPrismaResolver(): void {
  if (resolverInstalled || !app.isPackaged) {
    return
  }

  resolverInstalled = true
  const clientDir = path.join(
    process.resourcesPath,
    'app.asar.unpacked',
    'node_modules',
    '.prisma',
    'client',
  )
  const moduleApi = nodeRequire('node:module') as {
    _resolveFilename: (
      request: string,
      parent: NodeJS.Module | null | undefined,
      isMain: boolean,
      options?: { paths?: string[] },
    ) => string
  }
  const original = moduleApi._resolveFilename
  moduleApi._resolveFilename = function (request, parent, isMain, options) {
    if (request === '.prisma/client/default') {
      return path.join(clientDir, 'default.js')
    }
    if (request === '.prisma/client') {
      return path.join(clientDir, 'index.js')
    }
    return original.call(this, request, parent, isMain, options)
  }
}

export function isPortableApp(): boolean {
  return Boolean(process.env.PORTABLE_EXECUTABLE_DIR)
}

export function getDatabaseFilePath(): string {
  if (isPortableApp()) {
    return path.join(process.env.PORTABLE_EXECUTABLE_DIR as string, 'data', 'database.db')
  }

  return path.join(app.getPath('userData'), 'database.db')
}

export function toSqliteUrl(filePath: string): string {
  return `file:${encodeURI(filePath.replace(/\\/g, '/'))}`
}

function configureQueryEngine(): void {
  if (!app.isPackaged) {
    return
  }

  const candidates = [
    path.join(
      process.resourcesPath,
      'app.asar.unpacked',
      'node_modules',
      '.prisma',
      'client',
      'query_engine-windows.dll.node',
    ),
    path.join(process.resourcesPath, 'node_modules', '.prisma', 'client', 'query_engine-windows.dll.node'),
  ]
  const enginePath = candidates.find((candidate) => existsSync(candidate))
  if (enginePath) {
    process.env.PRISMA_QUERY_ENGINE_LIBRARY = enginePath
  }
}

function copyDatabase(source: string, target: string): void {
  copyFileSync(source, target)
  for (const suffix of ['-wal', '-shm']) {
    if (existsSync(`${source}${suffix}`)) {
      copyFileSync(`${source}${suffix}`, `${target}${suffix}`)
    }
  }
}

function adoptExistingDatabase(target: string): void {
  if (existsSync(target) || isPortableApp()) {
    return
  }

  const candidates = [
    path.join(app.getPath('appData'), 'Cabinet Médical', 'cabinet.db'),
    path.join(app.getPath('appData'), 'cabinet-manager', 'cabinet.db'),
    path.join(app.getAppPath(), 'data', 'cabinet.db'),
  ]

  for (const source of candidates) {
    if (existsSync(source) && path.resolve(source) !== path.resolve(target)) {
      copyDatabase(source, target)
      return
    }
  }
}

export function getPrisma(): PrismaClient {
  if (prisma) {
    return prisma
  }

  const filePath = getDatabaseFilePath()
  mkdirSync(path.dirname(filePath), { recursive: true })
  adoptExistingDatabase(filePath)
  configureQueryEngine()
  process.env.DATABASE_URL = toSqliteUrl(filePath)
  installPrismaResolver()

  const { PrismaClient } = nodeRequire('@prisma/client') as {
    PrismaClient: new (options: {
      datasources: { db: { url: string } }
    }) => PrismaClient
  }

  prisma = new PrismaClient({
    datasources: {
      db: {
        url: toSqliteUrl(filePath),
      },
    },
  })

  if (!app.isPackaged) {
    console.log(`[db] ${filePath}`)
  }

  bindPrisma(prisma)
  return prisma
}

export async function prepareDatabase(): Promise<void> {
  const client = getPrisma()
  await client.$queryRawUnsafe('PRAGMA foreign_keys = ON;')
  await client.$queryRawUnsafe('PRAGMA journal_mode = WAL;')
  await client.$queryRawUnsafe('PRAGMA synchronous = FULL;')
  await client.$queryRawUnsafe('PRAGMA busy_timeout = 5000;')

  const integrity = await client.$queryRawUnsafe<Array<{ integrity_check: string }>>(
    'PRAGMA integrity_check;',
  )
  if (integrity.some((row) => row.integrity_check !== 'ok')) {
    throw new Error('La base de données est endommagée. Aucune donnée n’a été effacée.')
  }
}

export async function backupDatabase(): Promise<void> {
  const filePath = getDatabaseFilePath()
  if (!existsSync(filePath)) {
    return
  }

  await flushDatabase()
  const directory = path.join(path.dirname(filePath), 'backups')
  mkdirSync(directory, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  copyFileSync(filePath, path.join(directory, `database-${stamp}.db`))

  const copies = readdirSync(directory)
    .filter((name) => name.startsWith('database-') && name.endsWith('.db'))
    .sort()
  for (const name of copies.slice(0, Math.max(0, copies.length - 15))) {
    rmSync(path.join(directory, name))
  }
}

export { flushDatabase }

export async function disconnectPrisma(): Promise<void> {
  prisma = null
  await disconnectBoundPrisma()
}
