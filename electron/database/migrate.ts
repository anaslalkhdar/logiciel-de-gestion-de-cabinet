import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { getPrisma } from './client'

const BASELINE = '20261110220159_init'

function migrationsDirectory(): string {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, 'migrations')
  }

  return path.join(app.getAppPath(), 'prisma', 'migrations')
}

function readMigrations(): { name: string; sql: string }[] {
  const root = migrationsDirectory()
  if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) {
    return []
  }

  return readdirSync(root)
    .filter((name) => statSync(path.join(root, name)).isDirectory())
    .sort()
    .map((name) => ({
      name,
      sql: readFileSync(path.join(root, name, 'migration.sql'), 'utf8'),
    }))
}

function statements(sql: string): string[] {
  return sql
    .split(';')
    .map((part) =>
      part
        .split('\n')
        .filter((line) => !line.trim().startsWith('--'))
        .join('\n')
        .trim(),
    )
    .filter((part) => part.length > 0)
}

export async function ensureMigrations(): Promise<void> {
  const prisma = getPrisma()
  await prisma.$executeRawUnsafe(
    'CREATE TABLE IF NOT EXISTS app_migrations (name TEXT NOT NULL PRIMARY KEY)',
  )

  const appliedRows = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
    'SELECT name FROM app_migrations',
  )
  const applied = new Set(appliedRows.map((row) => row.name))
  const tables = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
    "SELECT name FROM sqlite_master WHERE type = 'table'",
  )
  const tableNames = new Set(tables.map((row) => row.name))

  if (tableNames.has('User') && !applied.has(BASELINE)) {
    await prisma.$executeRaw`INSERT INTO app_migrations (name) VALUES (${BASELINE})`
    applied.add(BASELINE)
  }

  if (tableNames.has('_prisma_migrations')) {
    const prismaRows = await prisma.$queryRawUnsafe<Array<{ migration_name: string }>>(
      'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL',
    )
    for (const row of prismaRows) {
      if (applied.has(row.migration_name)) {
        continue
      }
      await prisma.$executeRaw`INSERT INTO app_migrations (name) VALUES (${row.migration_name})`
      applied.add(row.migration_name)
    }
  }

  for (const migration of readMigrations()) {
    if (applied.has(migration.name)) {
      continue
    }

    const sql = statements(migration.sql)
    await prisma.$transaction(async (tx) => {
      for (const statement of sql) {
        await tx.$executeRawUnsafe(statement)
      }
      await tx.$executeRaw`INSERT INTO app_migrations (name) VALUES (${migration.name})`
    })
    applied.add(migration.name)
  }
}
