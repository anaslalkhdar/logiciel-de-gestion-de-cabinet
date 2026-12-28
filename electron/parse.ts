import type { ZodType } from 'zod'
import { AppError } from './errors'

export function parseInput<T>(schema: ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (!result.success) {
    throw new AppError(result.error.issues[0]?.message ?? 'Données invalides.')
  }

  return result.data
}
