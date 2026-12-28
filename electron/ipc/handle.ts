import { ipcMain } from 'electron'
import type { IpcResult } from '@shared/ipc'
import { AppError } from '../errors'

export function registerHandler<TArgs, TResult>(
  channel: string,
  handler: (args: TArgs) => Promise<TResult>,
): void {
  ipcMain.handle(channel, async (_event, args: TArgs): Promise<IpcResult<TResult>> => {
    try {
      const data = await handler(args)
      return { ok: true, data }
    } catch (error) {
      if (error instanceof AppError) {
        return { ok: false, error: error.message }
      }

      console.error(`[ipc] ${channel}`, error)
      return { ok: false, error: 'Une erreur inattendue est survenue.' }
    }
  })
}
