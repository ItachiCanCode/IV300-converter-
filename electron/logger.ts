import fs from 'node:fs';
import path from 'node:path';
import type { LogLevel } from './ipc';

const MAX_LOG_BYTES = 2 * 1024 * 1024; // 2 MB rotation threshold

export interface StructuredLogRecord {
  ts: string;
  level: LogLevel;
  scope: string;
  message: string;
  meta?: Record<string, string | number | boolean | null>;
}

/**
 * Lightweight rotating JSONL logger stored inside the OS userData/logs directory.
 * Never logs secrets or full file payloads.
 */
export class StructuredLogger {
  private readonly logDir: string;
  private readonly logFile: string;
  private readonly archiveFile: string;

  constructor(userDataPath: string) {
    this.logDir = path.join(userDataPath, 'logs');
    this.logFile = path.join(this.logDir, 'iv300-desktop.jsonl');
    this.archiveFile = path.join(this.logDir, 'iv300-desktop.prev.jsonl');
    try {
      fs.mkdirSync(this.logDir, { recursive: true });
    } catch {
      // Ignore if directory creation fails in read-only environments
    }
  }

  public getLogPath(): string {
    return this.logFile;
  }

  public write(
    level: LogLevel,
    scope: string,
    message: string,
    meta?: Record<string, string | number | boolean | null>
  ): void {
    const record: StructuredLogRecord = {
      ts: new Date().toISOString(),
      level,
      scope,
      message,
      ...(meta ? { meta } : {}),
    };
    const line = `${JSON.stringify(record)}\n`;
    try {
      if (fs.existsSync(this.logFile)) {
        const stat = fs.statSync(this.logFile);
        if (stat.size >= MAX_LOG_BYTES) {
          fs.renameSync(this.logFile, this.archiveFile);
        }
      }
      fs.appendFileSync(this.logFile, line, { encoding: 'utf8' });
    } catch {
      // Never crash the app because a log append failed
    }
  }

  public tail(limit = 60): string[] {
    const safeLimit = Math.max(1, Math.min(250, Math.floor(limit)));
    try {
      if (!fs.existsSync(this.logFile)) return [];
      const content = fs.readFileSync(this.logFile, 'utf8');
      const lines = content.split(/\r?\n/).filter(Boolean);
      return lines.slice(-safeLimit);
    } catch {
      return [];
    }
  }
}
