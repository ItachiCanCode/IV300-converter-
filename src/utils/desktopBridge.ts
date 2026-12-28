import type { AppInfo, TrayState, UpdaterStatus } from '../../electron/ipc';

/**
 * Runtime-safe desktop bridge.
 * Uses strict Electron IPC when running inside Electron, and cleanly falls back
 * to browser-native Blob/Clipboard/offline APIs in the web preview.
 */
export function isElectronRuntime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.iv300Desktop?.isElectron);
}

export async function safeCopyText(text: string): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.iv300Desktop) {
    const res = await window.iv300Desktop.writeClipboard(text);
    return res.ok;
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall back to execCommand below
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export async function safeExportFile(
  suggestedName: string,
  content: string,
  extension: '.csv' | '.json' | '.md' | '.txt'
): Promise<{ ok: boolean; savedLabel: string }> {
  if (typeof window !== 'undefined' && window.iv300Desktop) {
    const res = await window.iv300Desktop.exportFile({ suggestedName, content, extension });
    if (res.canceled) return { ok: false, savedLabel: 'Export canceled' };
    if (res.error) return { ok: false, savedLabel: res.error };
    return { ok: true, savedLabel: res.savedPath ? `Saved to ${res.savedPath}` : `Saved ${suggestedName}` };
  }
  const mime =
    extension === '.json'
      ? 'application/json;charset=utf-8'
      : extension === '.csv'
      ? 'text/csv;charset=utf-8'
      : extension === '.md'
      ? 'text/markdown;charset=utf-8'
      : 'text/plain;charset=utf-8';
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = suggestedName.endsWith(extension) ? suggestedName : `${suggestedName}${extension}`;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  return { ok: true, savedLabel: `Downloaded ${a.download}` };
}

export async function safeSetTrayState(state: TrayState): Promise<void> {
  if (typeof window !== 'undefined' && window.iv300Desktop) {
    await window.iv300Desktop.setTrayState(state).catch(() => {});
  }
}

export async function safeGetAppInfo(): Promise<AppInfo | null> {
  if (typeof window !== 'undefined' && window.iv300Desktop) {
    return window.iv300Desktop.getAppInfo().catch(() => null);
  }
  return null;
}

export async function safeCheckUpdates(): Promise<UpdaterStatus | null> {
  if (typeof window !== 'undefined' && window.iv300Desktop) {
    return window.iv300Desktop.checkForUpdates().catch(() => null);
  }
  return null;
}

export async function safeLog(
  level: 'debug' | 'info' | 'warn' | 'error',
  scope: string,
  message: string,
  meta?: Record<string, string | number | boolean | null>
): Promise<void> {
  if (typeof window !== 'undefined' && window.iv300Desktop) {
    await window.iv300Desktop.log({ level, scope, message, meta }).catch(() => {});
  }
}
