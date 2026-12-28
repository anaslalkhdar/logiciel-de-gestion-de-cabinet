import type { PrismaClient } from '@prisma/client'

let prisma: PrismaClient | null = null

export function bindPrisma(client: PrismaClient): void {
  prisma = client
}

export function getPrisma(): PrismaClient {
  if (!prisma) {
    throw new Error('Base de données non initialisée.')
  }

  return prisma
}

export async function flushDatabase(): Promise<void> {
  const url = process.env.DATABASE_URL ?? ''
  if (!prisma || !url.startsWith('file:')) {
    return
  }

  await prisma.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE);')
}

export async function disconnectPrisma(): Promise<void> {
  if (!prisma) {
    return
  }

  await prisma.$disconnect()
  prisma = null
}
