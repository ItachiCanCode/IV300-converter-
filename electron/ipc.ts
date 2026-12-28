/**
 * Shared strictly typed IPC contract & runtime validators between
 * Electron main process, preload bridge, renderer UI, and integration tests.
 */

export const IPC_CHANNELS = {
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
  // Main -> Renderer push channels
  EVENT_MENU_ACTION: 'iv300:event:menu-action',
  EVENT_UPDATER_STATUS: 'iv300:event:updater-status',
  EVENT_FILES_DROPPED: 'iv300:event:files-dropped',
} as const;

export type IpcInvokeChannel =
  | typeof IPC_CHANNELS.APP_GET_INFO
  | typeof IPC_CHANNELS.DIALOG_OPEN_FILES
  | typeof IPC_CHANNELS.FS_READ_BATCH_FILE
  | typeof IPC_CHANNELS.FS_EXPORT_FILE
  | typeof IPC_CHANNELS.CLIPBOARD_WRITE_TEXT
  | typeof IPC_CHANNELS.SHELL_OPEN_EXTERNAL
  | typeof IPC_CHANNELS.LOGGER_WRITE
  | typeof IPC_CHANNELS.LOGGER_GET_TAIL
  | typeof IPC_CHANNELS.UPDATER_CHECK
  | typeof IPC_CHANNELS.UPDATER_GET_STATUS
  | typeof IPC_CHANNELS.TRAY_SET_STATE
  | typeof IPC_CHANNELS.WINDOW_CONTROL;

export type IpcEventChannel =
  | typeof IPC_CHANNELS.EVENT_MENU_ACTION
  | typeof IPC_CHANNELS.EVENT_UPDATER_STATUS
  | typeof IPC_CHANNELS.EVENT_FILES_DROPPED;

export const ALLOWED_BATCH_EXTENSIONS = ['.csv', '.json', '.txt'] as const;
export const ALLOWED_EXPORT_EXTENSIONS = ['.csv', '.json', '.md', '.sh', '.txt'] as const;
export const ALLOWED_MEDIA_EXTENSIONS = [
  '.mkv',
  '.mp4',
  '.mov',
  '.avi',
  '.m2ts',
  '.ts',
  '.webm',
  '.m4v',
  '.wmv',
] as const;

export const MAX_BATCH_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_EXPORT_BYTES = 20 * 1024 * 1024; // 20 MB
export const MAX_CLIPBOARD_CHARS = 2 * 1024 * 1024;

export type TrayState = 'idle' | 'validating' | 'computing' | 'verified' | 'error';
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type WindowAction = 'minimize' | 'toggle-maximize' | 'toggle-fullscreen' | 'close';

export type MenuAction =
  | 'open-command-palette'
  | 'focus-input'
  | 'new-batch'
  | 'export-snapshot'
  | 'undo'
  | 'redo'
  | 'toggle-lock'
  | 'cycle-theme'
  | 'toggle-density'
  | 'open-downloads'
  | 'show-shortcuts';

export interface AppInfo {
  version: string;
  platform: string;
  arch: string;
  isPackaged: boolean;
  offlineCapable: boolean;
  electronVersion: string;
  chromeVersion: string;
  nodeVersion: string;
  userDataPath: string;
}

export interface OpenFilesResult {
  canceled: boolean;
  paths: string[];
}

export interface ReadBatchFileRequest {
  filePath: string;
}

export interface ReadBatchFileResult {
  ok: boolean;
  name: string;
  content: string;
  bytes: number;
  error?: string;
}

export interface ExportFileRequest {
  suggestedName: string;
  content: string;
  extension: (typeof ALLOWED_EXPORT_EXTENSIONS)[number];
}

export interface ExportFileResult {
  canceled: boolean;
  savedPath?: string;
  bytes: number;
  error?: string;
}

export interface LogWriteRequest {
  level: LogLevel;
  scope: string;
  message: string;
  meta?: Record<string, string | number | boolean | null>;
}

export interface UpdaterStatus {
  state: 'idle' | 'checking' | 'available' | 'up-to-date' | 'offline' | 'error';
  currentVersion: string;
  availableVersion?: string;
  message: string;
  checkedAt?: string;
}

export interface Iv300DesktopBridge {
  isElectron: true;
  getAppInfo: () => Promise<AppInfo>;
  openFiles: (mode: 'batch' | 'media') => Promise<OpenFilesResult>;
  readBatchFile: (req: ReadBatchFileRequest) => Promise<ReadBatchFileResult>;
  exportFile: (req: ExportFileRequest) => Promise<ExportFileResult>;
  writeClipboard: (text: string) => Promise<{ ok: boolean }>;
  openExternal: (url: string) => Promise<{ ok: boolean; error?: string }>;
  log: (entry: LogWriteRequest) => Promise<void>;
  getLogTail: (limit?: number) => Promise<string[]>;
  checkForUpdates: () => Promise<UpdaterStatus>;
  getUpdaterStatus: () => Promise<UpdaterStatus>;
  setTrayState: (state: TrayState) => Promise<void>;
  controlWindow: (action: WindowAction) => Promise<void>;
  onMenuAction: (listener: (action: MenuAction) => void) => () => void;
  onUpdaterStatus: (listener: (status: UpdaterStatus) => void) => () => void;
  onFilesDropped: (listener: (paths: string[]) => void) => () => void;
}

const VALID_TRAY_STATES = new Set<string>(['idle', 'validating', 'computing', 'verified', 'error']);
const VALID_LOG_LEVELS = new Set<string>(['debug', 'info', 'warn', 'error']);
const VALID_WINDOW_ACTIONS = new Set<string>(['minimize', 'toggle-maximize', 'toggle-fullscreen', 'close']);
const VALID_EXPORT_EXTS = new Set<string>(ALLOWED_EXPORT_EXTENSIONS);
const VALID_BATCH_EXTS = new Set<string>(ALLOWED_BATCH_EXTENSIONS);

/** Runtime validator: allows strictly https:// URLs without embedded credentials. */
export function isSafeExternalUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return false;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function sanitizeSuggestedFilename(raw: unknown, fallback = 'iv300-export.txt'): string {
  if (typeof raw !== 'string') return fallback;
  const base = raw.split(/[\\/]/).pop() ?? fallback;
  const cleaned = base
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return fallback;
  return cleaned.slice(0, 140);
}

export function hasAllowedExtension(filePath: string, allowSet: Set<string>): boolean {
  const lower = filePath.toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return false;
  return allowSet.has(lower.slice(dot));
}

export function validateBatchFilePath(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof raw !== 'string' || raw.trim().length === 0 || raw.length > 1024) {
    return { ok: false, error: 'Invalid file path.' };
  }
  if (raw.includes('\0')) {
    return { ok: false, error: 'Null byte rejected in file path.' };
  }
  if (!hasAllowedExtension(raw, VALID_BATCH_EXTS)) {
    return { ok: false, error: 'Only .csv, .json, and .txt batch files are supported.' };
  }
  return { ok: true, value: raw };
}

export function validateExportRequest(
  raw: unknown
): { ok: true; value: ExportFileRequest } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Invalid export payload.' };
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.extension !== 'string' || !VALID_EXPORT_EXTS.has(obj.extension)) {
    return { ok: false, error: 'Unsupported export extension.' };
  }
  if (typeof obj.content !== 'string' || obj.content.length > MAX_EXPORT_BYTES) {
    return { ok: false, error: 'Export content missing or exceeds 20 MB safety limit.' };
  }
  return {
    ok: true,
    value: {
      suggestedName: sanitizeSuggestedFilename(obj.suggestedName, `iv300-export${obj.extension}`),
      content: obj.content,
      extension: obj.extension as ExportFileRequest['extension'],
    },
  };
}

export function validateLogEntry(raw: unknown): LogWriteRequest | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.level !== 'string' || !VALID_LOG_LEVELS.has(obj.level)) return null;
  if (typeof obj.scope !== 'string' || typeof obj.message !== 'string') return null;
  const meta: Record<string, string | number | boolean | null> = {};
  if (obj.meta && typeof obj.meta === 'object' && !Array.isArray(obj.meta)) {
    for (const [k, v] of Object.entries(obj.meta as Record<string, unknown>).slice(0, 16)) {
      if (
        typeof v === 'string' ||
        typeof v === 'number' ||
        typeof v === 'boolean' ||
        v === null
      ) {
        meta[k.slice(0, 48)] = typeof v === 'string' ? v.slice(0, 240) : v;
      }
    }
  }
  return {
    level: obj.level as LogLevel,
    scope: obj.scope.slice(0, 64),
    message: obj.message.slice(0, 500),
    meta: Object.keys(meta).length > 0 ? meta : undefined,
  };
}

export function validateTrayState(raw: unknown): TrayState | null {
  return typeof raw === 'string' && VALID_TRAY_STATES.has(raw) ? (raw as TrayState) : null;
}

export function validateWindowAction(raw: unknown): WindowAction | null {
  return typeof raw === 'string' && VALID_WINDOW_ACTIONS.has(raw) ? (raw as WindowAction) : null;
}
