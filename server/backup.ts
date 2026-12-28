import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { disconnectPrisma } from '../electron/database/registry'
import { AppError } from '../electron/errors'

const MAX_BYTES = 32 * 1024 * 1024

function databaseUrl(): string {
  const url = process.env.DATABASE_URL
  if (!url) {
    throw new AppError('Base de données non configurée.')
  }

  return url
}

function run(command: string, args: string[], input?: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'pipe', 'pipe'] })
    const stdout: Buffer[] = []
    const stderr: Buffer[] = []
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk))
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk))
    child.on('error', (error) => reject(error))
    child.on('close', (code) => {
      if (code === 0) {
        resolve(Buffer.concat(stdout))
        return
      }

      const detail = Buffer.concat(stderr).toString('utf8').trim()
      reject(new AppError(detail || `${command} a échoué.`))
    })
    if (input) {
      child.stdin.end(input)
    } else {
      child.stdin.end()
    }
  })
}

export async function dumpDatabase(): Promise<Buffer> {
  return run('pg_dump', [
    '--dbname',
    databaseUrl(),
    '--clean',
    '--if-exists',
    '--no-owner',
    '--no-privileges',
    '--format=plain',
  ])
}

export async function restoreDatabase(sql: Buffer, reconnect: () => Promise<void>): Promise<void> {
  if (sql.length === 0 || sql.length > MAX_BYTES) {
    throw new AppError('Le fichier de sauvegarde est vide ou trop volumineux.')
  }

  const text = sql.toString('utf8')
  if (!text.includes('PostgreSQL database dump') && !text.startsWith('--')) {
    throw new AppError('Le fichier choisi n’est pas une sauvegarde PostgreSQL.')
  }

  const directory = await mkdtemp(path.join(tmpdir(), 'cabinet-restore-'))
  const filePath = path.join(directory, 'restore.sql')

  try {
    await writeFile(filePath, sql, { mode: 0o600 })
    await disconnectPrisma()
    await run('psql', ['--dbname', databaseUrl(), '--set', 'ON_ERROR_STOP=1', '--file', filePath])
  } catch (error) {
    await reconnect()
    throw error instanceof AppError
      ? error
      : new AppError('Restauration impossible.')
  } finally {
    await rm(directory, { recursive: true, force: true })
  }

  await reconnect()
}
