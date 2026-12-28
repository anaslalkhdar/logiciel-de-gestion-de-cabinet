import type { IpcResult } from '@shared/ipc'

export async function call<T>(request: Promise<IpcResult<T>>): Promise<T> {
  const result = await request
  if (!result.ok) {
    throw new Error(result.error)
  }

  return result.data
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback
}
