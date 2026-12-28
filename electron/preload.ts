import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type {
  Iv300DesktopBridge,
  MenuAction,
  UpdaterStatus,
} from './ipc';

/**
 * Inlined IPC channel constants so preload.js has ZERO runtime relative
 * `require('./ipc')` calls and works reliably with `sandbox: true`.
 */
const IPC_CHANNELS = {
  APP_GET_INFO: 'iv300:app:get-info',
  DIALOG_OPEN_FILES: 'iv300:dialog:open-files',
  FS_READ_BATCH_FILE: 'iv300:fs:read-batch-file',
  FS_EXPORT_FILE: 'iv300:fs:export-file',
  CLIPBOARD_WRITE_TEXT: 'iv300:clipboard:write-text',
  SHELL_OPEN_EXTERNAL: 'iv300:shell:open-external',
  LOGGER_WRITE: 'iv300:logger:write',
  LOGGER_GET_TAIL: 'iv300:logger:get-tail',
  UPDATER_CHECK: 'iv300:updater:check',
  UPDATER_GET_STATUS: 'iv300:updater:get-status',
  TRAY_SET_STATE: 'iv300:tray:set-state',
  WINDOW_CONTROL: 'iv300:window:control',
  EVENT_MENU_ACTION: 'iv300:event:menu-action',
  EVENT_UPDATER_STATUS: 'iv300:event:updater-status',
  EVENT_FILES_DROPPED: 'iv300:event:files-dropped',
} as const;

/**
 * Isolated preload bridge.
 * Renderer runs with contextIsolation: true, nodeIntegration: false, sandbox: true.
 * Only these typed, validated methods cross the boundary.
 */
const api: Iv300DesktopBridge = {
  isElectron: true,
  getAppInfo: () => ipcRenderer.invoke(IPC_CHANNELS.APP_GET_INFO),
  openFiles: (mode) => ipcRenderer.invoke(IPC_CHANNELS.DIALOG_OPEN_FILES, mode === 'media' ? 'media' : 'batch'),
  readBatchFile: (req) => ipcRenderer.invoke(IPC_CHANNELS.FS_READ_BATCH_FILE, req),
  exportFile: (req) => ipcRenderer.invoke(IPC_CHANNELS.FS_EXPORT_FILE, req),
  writeClipboard: (text) => ipcRenderer.invoke(IPC_CHANNELS.CLIPBOARD_WRITE_TEXT, text),
  openExternal: (url) => ipcRenderer.invoke(IPC_CHANNELS.SHELL_OPEN_EXTERNAL, url),
  log: (entry) => ipcRenderer.invoke(IPC_CHANNELS.LOGGER_WRITE, entry),
  getLogTail: (limit) => ipcRenderer.invoke(IPC_CHANNELS.LOGGER_GET_TAIL, limit),
  checkForUpdates: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_CHECK),
  getUpdaterStatus: () => ipcRenderer.invoke(IPC_CHANNELS.UPDATER_GET_STATUS),
  setTrayState: (state) => ipcRenderer.invoke(IPC_CHANNELS.TRAY_SET_STATE, state),
  controlWindow: (action) => ipcRenderer.invoke(IPC_CHANNELS.WINDOW_CONTROL, action),
  onMenuAction: (listener) => {
    const handler = (_event: IpcRendererEvent, action: MenuAction) => listener(action);
    ipcRenderer.on(IPC_CHANNELS.EVENT_MENU_ACTION, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.EVENT_MENU_ACTION, handler);
  },
  onUpdaterStatus: (listener) => {
    const handler = (_event: IpcRendererEvent, status: UpdaterStatus) => listener(status);
    ipcRenderer.on(IPC_CHANNELS.EVENT_UPDATER_STATUS, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.EVENT_UPDATER_STATUS, handler);
  },
  onFilesDropped: (listener) => {
    const handler = (_event: IpcRendererEvent, paths: string[]) => {
      if (Array.isArray(paths)) {
        listener(paths.filter((p): p is string => typeof p === 'string'));
      }
    };
    ipcRenderer.on(IPC_CHANNELS.EVENT_FILES_DROPPED, handler);
    return () => ipcRenderer.removeListener(IPC_CHANNELS.EVENT_FILES_DROPPED, handler);
  },
};

contextBridge.exposeInMainWorld('iv300Desktop', api);
