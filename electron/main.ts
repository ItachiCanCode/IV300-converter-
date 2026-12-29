import {
  app,
  BrowserWindow,
  clipboard,
  crashReporter,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  shell,
  Tray,
  type MenuItemConstructorOptions,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_BATCH_EXTENSIONS,
  ALLOWED_MEDIA_EXTENSIONS,
  IPC_CHANNELS,
  isSafeExternalUrl,
  MAX_BATCH_FILE_BYTES,
  MAX_CLIPBOARD_CHARS,
  validateBatchFilePath,
  validateExportRequest,
  validateLogEntry,
  validateTrayState,
  validateWindowAction,
  type AppInfo,
  type MenuAction,
  type TrayState,
  type UpdaterStatus,
} from './ipc';
import { StructuredLogger } from './logger';

const isDev = !app.isPackaged && Boolean(process.env.VITE_DEV_SERVER_URL);
const APP_NAME = 'IV300 Converter';
const TRAY_LABEL_MAP: Record<TrayState, string> = {
  idle: 'Ready',
  validating: 'Validating input...',
  computing: 'Converting pipeline...',
  verified: 'Verified',
  error: 'Needs attention',
};

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let logger: StructuredLogger | null = null;
let isQuitting = false;
let currentUpdaterStatus: UpdaterStatus = {
  state: 'idle',
  currentVersion: app.getVersion(),
  message: 'Offline-ready. Manual update checks enabled.',
};

// Local-only crash reporter (no unsolicited telemetry upload; set submitURL via env for production).
const crashSubmitUrl = process.env.IV300_CRASH_SUBMIT_URL?.trim() ?? '';
if (crashSubmitUrl && isSafeExternalUrl(crashSubmitUrl)) {
  crashReporter.start({
    productName: APP_NAME,
    companyName: 'IV300',
    submitURL: crashSubmitUrl,
    uploadToServer: true,
    compress: true,
  });
} else {
  crashReporter.start({
    productName: APP_NAME,
    companyName: 'IV300',
    uploadToServer: false,
  });
}

function sendMenuAction(action: MenuAction): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    mainWindow.webContents.send(IPC_CHANNELS.EVENT_MENU_ACTION, action);
  }
}

function resolveIconPath(): string {
  const candidates = [
    path.join(app.getAppPath(), 'dist', 'icon-512.png'),
    path.join(app.getAppPath(), 'public', 'icon-512.png'),
    path.join(app.getAppPath(), 'dist', 'icon-192.png'),
    path.join(app.getAppPath(), 'public', 'icon-192.png'),
    path.join(process.resourcesPath ?? '', 'icon-512.png'),
    path.join(app.getAppPath(), 'desktop', 'icon-256.png'),
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return '';
}

function buildAppMenu(): Menu {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(isMac
      ? ([
          {
            label: app.name,
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              { role: 'services' },
              { type: 'separator' },
              { role: 'hide' },
              { role: 'hideOthers' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ] as MenuItemConstructorOptions[])
      : []),
    {
      label: 'File',
      submenu: [
        { label: 'Open Conversion Queue', accelerator: 'CmdOrCtrl+O', click: () => sendMenuAction('new-batch') },
        { label: 'Export Profile (.iv300.json)...', accelerator: 'CmdOrCtrl+S', click: () => sendMenuAction('export-snapshot') },
        { type: 'separator' },
        { label: 'Batch Library Parser', accelerator: 'CmdOrCtrl+L', click: () => sendMenuAction('focus-input') },
        { label: 'Downloads & Verified Archives', click: () => sendMenuAction('open-downloads') },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Command Palette', accelerator: 'CmdOrCtrl+K', click: () => sendMenuAction('open-command-palette') },
        { label: 'Display & Performance Settings...', accelerator: 'CmdOrCtrl+Shift+T', click: () => sendMenuAction('cycle-theme') },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Help',
      submenu: [
        { label: "What's New in v2.7.0", accelerator: 'CmdOrCtrl+/', click: () => sendMenuAction('show-shortcuts') },
        {
          label: 'Open Logs Folder',
          click: () => {
            if (logger) void shell.openPath(path.dirname(logger.getLogPath()));
          },
        },
        {
          label: 'Check for Updates',
          click: () => {
            void runUpdateCheck().then((st) => {
              mainWindow?.webContents.send(IPC_CHANNELS.EVENT_UPDATER_STATUS, st);
            });
          },
        },
      ],
    },
  ];
  return Menu.buildFromTemplate(template);
}

function showAndFocusMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function setupTray(): void {
  try {
    const iconPath = resolveIconPath();
    const icon = iconPath ? nativeImage.createFromPath(iconPath).resize({ width: 16, height: 16 }) : nativeImage.createEmpty();
    tray = new Tray(icon);
    tray.setToolTip(`${APP_NAME} — Ready`);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: `Open ${APP_NAME}`, click: () => showAndFocusMainWindow() },
        { label: 'Command Palette (Cmd/Ctrl+K)', click: () => sendMenuAction('open-command-palette') },
        { label: 'Open Conversion Queue', click: () => sendMenuAction('new-batch') },
        { label: 'Toggle Full Screen (F11)', click: () => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.setFullScreen(!mainWindow.isFullScreen());
          }
        }},
        { type: 'separator' },
        {
          label: 'Quit',
          click: () => {
            isQuitting = true;
            app.quit();
          },
        },
      ])
    );
    tray.on('double-click', () => showAndFocusMainWindow());
  } catch (err) {
    tray = null;
    logger?.write('warn', 'tray', 'System tray unavailable on this desktop environment', {
      reason: err instanceof Error ? err.message : 'unknown',
    });
  }
}

async function runUpdateCheck(): Promise<UpdaterStatus> {
  currentUpdaterStatus = {
    state: 'checking',
    currentVersion: app.getVersion(),
    message: 'Checking release feed...',
    checkedAt: new Date().toISOString(),
  };
  try {
    // Dynamically load electron-updater only when packaged with a release feed configured.
    if (!app.isPackaged) {
      currentUpdaterStatus = {
        state: 'offline',
        currentVersion: app.getVersion(),
        message: 'Auto-update runs in signed packaged builds. Offline mode active.',
        checkedAt: new Date().toISOString(),
      };
      return currentUpdaterStatus;
    }
    const { autoUpdater } = await import('electron-updater');
    autoUpdater.autoDownload = false;
    const result = await autoUpdater.checkForUpdates();
    const nextVer = result?.updateInfo?.version;
    if (nextVer && nextVer !== app.getVersion()) {
      currentUpdaterStatus = {
        state: 'available',
        currentVersion: app.getVersion(),
        availableVersion: nextVer,
        message: `Version ${nextVer} is available for download.`,
        checkedAt: new Date().toISOString(),
      };
    } else {
      currentUpdaterStatus = {
        state: 'up-to-date',
        currentVersion: app.getVersion(),
        message: `IV300 Converter ${app.getVersion()} is up to date.`,
        checkedAt: new Date().toISOString(),
      };
    }
  } catch (err) {
    logger?.write('warn', 'updater', 'Update check skipped/offline', {
      reason: err instanceof Error ? err.message : 'unknown',
    });
    currentUpdaterStatus = {
      state: 'offline',
      currentVersion: app.getVersion(),
      message: 'Offline or no update feed reachable — continuing locally.',
      checkedAt: new Date().toISOString(),
    };
  }
  return currentUpdaterStatus;
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC_CHANNELS.APP_GET_INFO, (): AppInfo => ({
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    isPackaged: app.isPackaged,
    offlineCapable: true,
    electronVersion: process.versions.electron ?? 'unknown',
    chromeVersion: process.versions.chrome ?? 'unknown',
    nodeVersion: process.versions.node ?? 'unknown',
    userDataPath: app.getPath('userData'),
  }));

  ipcMain.handle(IPC_CHANNELS.DIALOG_OPEN_FILES, async (_event, mode: unknown) => {
    if (!mainWindow) return { canceled: true, paths: [] };
    const isMedia = mode === 'media';
    const exts = (isMedia ? ALLOWED_MEDIA_EXTENSIONS : ALLOWED_BATCH_EXTENSIONS).map((e) =>
      e.replace(/^\./, '')
    );
    const res = await dialog.showOpenDialog(mainWindow, {
      title: isMedia ? 'Select Video Files' : 'Import Batch CSV / JSON / TXT',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: isMedia ? 'Video Files' : 'Batch Data Files', extensions: exts },
      ],
    });
    return { canceled: res.canceled, paths: res.filePaths };
  });

  ipcMain.handle(IPC_CHANNELS.FS_READ_BATCH_FILE, async (_event, req: unknown) => {
    const filePathRaw = req && typeof req === 'object' ? (req as { filePath?: unknown }).filePath : null;
    const valid = validateBatchFilePath(filePathRaw);
    if (!valid.ok) {
      return { ok: false, name: '', content: '', bytes: 0, error: valid.error };
    }
    const resolved = path.resolve(valid.value);
    try {
      const stat = fs.statSync(resolved);
      if (!stat.isFile()) {
        return { ok: false, name: path.basename(resolved), content: '', bytes: 0, error: 'Target is not a regular file.' };
      }
      if (stat.size > MAX_BATCH_FILE_BYTES) {
        return { ok: false, name: path.basename(resolved), content: '', bytes: stat.size, error: 'File exceeds 10 MB safety limit.' };
      }
      const content = fs.readFileSync(resolved, 'utf8');
      logger?.write('info', 'fs', 'Loaded batch file', { name: path.basename(resolved), bytes: stat.size });
      return { ok: true, name: path.basename(resolved), content, bytes: stat.size };
    } catch (err) {
      return {
        ok: false,
        name: path.basename(resolved),
        content: '',
        bytes: 0,
        error: err instanceof Error ? err.message : 'Could not read file.',
      };
    }
  });

  ipcMain.handle(IPC_CHANNELS.FS_EXPORT_FILE, async (_event, rawReq: unknown) => {
    if (!mainWindow) return { canceled: true, bytes: 0 };
    const valid = validateExportRequest(rawReq);
    if (!valid.ok) {
      return { canceled: true, bytes: 0, error: valid.error };
    }
    const extNoDot = valid.value.extension.slice(1);
    const save = await dialog.showSaveDialog(mainWindow, {
      title: 'Export IV300 Output',
      defaultPath: valid.value.suggestedName,
      filters: [{ name: `${extNoDot.toUpperCase()} File`, extensions: [extNoDot] }],
    });
    if (save.canceled || !save.filePath) {
      return { canceled: true, bytes: 0 };
    }
    const resolved = path.resolve(save.filePath);
    fs.writeFileSync(resolved, valid.value.content, 'utf8');
    const bytes = Buffer.byteLength(valid.value.content, 'utf8');
    logger?.write('info', 'fs', 'Exported file', { ext: valid.value.extension, bytes });
    return { canceled: false, savedPath: resolved, bytes };
  });

  ipcMain.handle(IPC_CHANNELS.CLIPBOARD_WRITE_TEXT, (_event, text: unknown) => {
    if (typeof text !== 'string' || text.length > MAX_CLIPBOARD_CHARS) {
      return { ok: false };
    }
    clipboard.writeText(text);
    return { ok: true };
  });

  ipcMain.handle(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, async (_event, url: unknown) => {
    if (!isSafeExternalUrl(url)) {
      logger?.write('warn', 'security', 'Blocked unsafe external URL');
      return { ok: false, error: 'Only safe https:// URLs can be opened.' };
    }
    await shell.openExternal(url);
    return { ok: true };
  });

  ipcMain.handle(IPC_CHANNELS.LOGGER_WRITE, (_event, raw: unknown) => {
    const entry = validateLogEntry(raw);
    if (!entry) return;
    logger?.write(entry.level, entry.scope, entry.message, entry.meta);
  });

  ipcMain.handle(IPC_CHANNELS.LOGGER_GET_TAIL, (_event, limit: unknown) => {
    const n = typeof limit === 'number' && Number.isFinite(limit) ? limit : 60;
    return logger?.tail(n) ?? [];
  });

  ipcMain.handle(IPC_CHANNELS.UPDATER_CHECK, () => runUpdateCheck());
  ipcMain.handle(IPC_CHANNELS.UPDATER_GET_STATUS, () => currentUpdaterStatus);

  ipcMain.handle(IPC_CHANNELS.TRAY_SET_STATE, (_event, rawState: unknown) => {
    const state = validateTrayState(rawState);
    if (!state || !tray) return;
    tray.setToolTip(`${APP_NAME} — ${TRAY_LABEL_MAP[state]}`);
  });

  ipcMain.handle(IPC_CHANNELS.WINDOW_CONTROL, (_event, rawAction: unknown) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const action = validateWindowAction(rawAction);
    if (action === 'minimize') mainWindow.minimize();
    else if (action === 'toggle-maximize') {
      if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === 'toggle-fullscreen') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
    } else if (action === 'close') {
      isQuitting = true;
      mainWindow.close();
    }
  });
}

function createMainWindow(): void {
  const iconPath = resolveIconPath();
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    fullscreen: true,
    autoHideMenuBar: true,
    backgroundColor: '#000000',
    title: APP_NAME,
    icon: iconPath || undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);

  // Content Security Policy matching the web preview (with blob:/data: media & local fetch)
  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          isDev
            ? "default-src 'self' http://127.0.0.1:* http://localhost:* ws://localhost:* data: blob:; script-src 'self' 'unsafe-inline' http://localhost:*; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self' http://127.0.0.1:* http://localhost:* ws://localhost:* https://api.github.com data: blob:;"
            : "default-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self' data: blob: https://api.github.com; object-src 'none'; base-uri 'self';",
        ],
      },
    });
  });

  // Prevent unexpected navigation or popup windows
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.VITE_DEV_SERVER_URL ?? '';
    const allowedLocal = url.startsWith('file://') || (devUrl && url.startsWith(devUrl));
    if (!allowedLocal) {
      event.preventDefault();
      if (isSafeExternalUrl(url)) {
        void shell.openExternal(url);
      }
    }
  });

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    logger?.write('error', 'renderer', 'Failed to load renderer URL', {
      errorCode,
      errorDescription,
      url: validatedURL,
    });
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    logger?.write('error', 'renderer', 'Renderer process exited unexpectedly', {
      reason: details.reason,
      exitCode: details.exitCode,
    });
  });

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!mainWindow.isFullScreen()) {
      mainWindow.setFullScreen(true);
    }
    mainWindow.show();
    mainWindow.focus();
    logger?.write('info', 'app', 'Main window ready (fullscreen)');
  });

  mainWindow.on('close', () => {
    isQuitting = true;
  });

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    void mainWindow.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void mainWindow.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
  }
}

process.on('uncaughtException', (err) => {
  logger?.write('error', 'crash', 'Uncaught exception', { message: err.message });
});

process.on('unhandledRejection', (reason) => {
  logger?.write('error', 'crash', 'Unhandled rejection', {
    message: reason instanceof Error ? reason.message : String(reason),
  });
});

app.whenReady().then(() => {
  logger = new StructuredLogger(app.getPath('userData'));
  logger.write('info', 'app', 'Starting IV300 Converter', {
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
  });

  Menu.setApplicationMenu(buildAppMenu());
  registerIpcHandlers();
  createMainWindow();
  setupTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    } else {
      mainWindow?.show();
    }
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
