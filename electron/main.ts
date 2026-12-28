import { join } from 'node:path'
import { app, BrowserWindow, dialog, Menu } from 'electron'
import { disconnectPrisma, flushDatabase, prepareDatabase, backupDatabase } from './database/client'
import { ensureMigrations } from './database/migrate'
import { registerIpc } from './ipc/register'

app.setName('CabinetManager')

let mainWindow: BrowserWindow | null = null

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#eef3f4',
    title: 'Cabinet de médecine générale',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.on('ready-to-show', () => {
    mainWindow?.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  const rendererUrl = process.env.ELECTRON_RENDERER_URL
  if (rendererUrl) {
    void mainWindow.loadURL(rendererUrl)
    return
  }

  void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()

if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) {
      return
    }

    if (mainWindow.isMinimized()) {
      mainWindow.restore()
    }

    mainWindow.focus()
  })

  app.whenReady().then(async () => {
    Menu.setApplicationMenu(null)
    registerIpc()

    try {
      await ensureMigrations()
      await prepareDatabase()
    } catch (error) {
      console.error(error)
      dialog.showErrorBox(
        'Cabinet de médecine générale',
        error instanceof Error ? error.message : 'Impossible de préparer la base de données.',
      )
      app.quit()
      return
    }

    try {
      await backupDatabase()
    } catch (error) {
      console.error('[db] backup', error)
    }

    createWindow()
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow()
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })

  let flushing = false
  app.on('before-quit', (event) => {
    if (flushing) {
      return
    }

    event.preventDefault()
    flushing = true
    void flushDatabase()
      .catch((error: unknown) => {
        console.error('[db] flush', error)
      })
      .finally(() => {
        void disconnectPrisma().finally(() => {
          app.quit()
        })
      })
  })
}
