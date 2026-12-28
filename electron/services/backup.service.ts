import { copyFile, readFile, rm } from 'node:fs/promises'
import path from 'node:path'
import { dialog } from 'electron'
import type { BackupResult } from '@shared/types'
import {
  disconnectPrisma,
  getDatabaseFilePath,
  getPrisma,
  prepareDatabase,
} from '../database/client'
import { AppError } from '../errors'

async function assertSqliteFile(filePath: string): Promise<void> {
  const header = await readFile(filePath)
  if (!header.subarray(0, 15).toString('utf8').startsWith('SQLite format 3')) {
    throw new AppError('Le fichier choisi n’est pas une base SQLite.')
  }
}

export async function createBackup(kind: 'backup' | 'export' = 'backup'): Promise<BackupResult> {
  const stamp = new Date().toISOString().slice(0, 10)
  const exporting = kind === 'export'
  const result = await dialog.showSaveDialog({
    title: exporting ? 'Exporter toutes les données' : 'Créer une sauvegarde',
    defaultPath: exporting ? `Export_Cabinet_${stamp}.db` : `Backup_Cabinet_${stamp}.db`,
    filters: [{ name: 'Base SQLite', extensions: ['db'] }],
  })

  if (result.canceled || !result.filePath) {
    return { cancelled: true, filePath: null, loggedOut: false }
  }

  const databasePath = getDatabaseFilePath()
  await getPrisma().$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);')
  await copyFile(databasePath, result.filePath)

  return { cancelled: false, filePath: result.filePath, loggedOut: false }
}

export async function restoreBackup(): Promise<BackupResult> {
  const result = await dialog.showOpenDialog({
    title: 'Restaurer une sauvegarde',
    filters: [{ name: 'Base SQLite', extensions: ['db'] }],
    properties: ['openFile'],
  })

  if (result.canceled || !result.filePaths[0]) {
    return { cancelled: true, filePath: null, loggedOut: false }
  }

  const source = result.filePaths[0]
  const target = getDatabaseFilePath()
  if (path.resolve(source) === path.resolve(target)) {
    throw new AppError('Choisissez un fichier différent de la base actuelle.')
  }

  await assertSqliteFile(source)
  await getPrisma().$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);')
  await copyFile(target, `${target}.before-restore`)
  await disconnectPrisma()
  await rm(`${target}-wal`, { force: true })
  await rm(`${target}-shm`, { force: true })
  await copyFile(source, target)
  await prepareDatabase()

  return { cancelled: false, filePath: source, loggedOut: false }
}
