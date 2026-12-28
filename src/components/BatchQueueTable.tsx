import { type ChangeEvent, type Dispatch, type DragEvent, Fragment, type SetStateAction, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileVideo,
  GripVertical,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Search,
  Terminal,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  buildPipelinePreview,
  parsePlexMediaName,
  type WorkbenchConfig,
} from '../utils/iv300Logic';
import type { StoredQueueItem } from '../utils/localPrefs';
import { playPs5Sound } from '../utils/ps5Audio';
import { formatMediaDuration, probeLocalVideoFile } from '../utils/videoMetadata';

export type QueueItemStatus = StoredQueueItem['status'];
export type BatchQueueItem = StoredQueueItem;

interface BatchQueueTableProps {
  items: BatchQueueItem[];
  setItems: Dispatch<SetStateAction<BatchQueueItem[]>>;
  config: WorkbenchConfig;
  pipelineName: string;
  targetResolution: string;
  audioSummary: string;
  isSimulating: boolean;
  onSyncSimulating?: (active: boolean) => void;
}

const ROW_DRAG_MIME = 'application/x-iv300-row-id';
const VIDEO_EXT_RE = /\.(mkv|mp4|mov|avi|m4v|webm|ts|m2ts|wmv|flv|mpg|mpeg)$/i;
const GB = 1024 * 1024 * 1024;
const MB = 1024 * 1024;

export const INITIAL_QUEUE: readonly BatchQueueItem[] = [
  {
    id: 'seed-1',
    filename: 'Blade.Runner.2049.2017.2160p.UHD.BluRay.HDR10.mkv',
    sizeBytes: Math.round(14.8 * GB),
    container: 'MKV',
    sourceLabel: '4K HDR10',
    width: 3840,
    height: 1608,
    durationSec: 9814,
    progress: 100,
    status: 'completed',
  },
  {
    id: 'seed-2',
    filename: 'Dune.Part.Two.2024.2160p.WEB-DL.TrueHD.Atmos.mkv',
    sizeBytes: Math.round(9.4 * GB),
    container: 'MKV',
    sourceLabel: '4K TrueHD',
    width: 3840,
    height: 1600,
    durationSec: 9960,
    progress: 64.8,
    status: 'converting',
  },
  {
    id: 'seed-3',
    filename: 'Interstellar.2014.1080p.BluRay.DTS-HD.MA.mkv',
    sizeBytes: Math.round(6.2 * GB),
    container: 'MKV',
    sourceLabel: '1080p DTS-HD',
    width: 1920,
    height: 1080,
    durationSec: 10140,
    progress: 0,
    status: 'queued',
  },
  {
    id: 'seed-4',
    filename: 'Oppenheimer.2023.2160p.HDR.AAC.2.0.mp4',
    sizeBytes: Math.round(7.6 * GB),
    container: 'MP4',
    sourceLabel: '4K Stereo',
    width: 3840,
    height: 2160,
    durationSec: 10800,
    progress: 28.5,
    status: 'paused',
  },
  {
    id: 'seed-5',
    filename: 'Arrival.2016.REMUX.HEVC.CorruptHeader.ts',
    sizeBytes: Math.round(4.1 * GB),
    container: 'TS',
    sourceLabel: 'HEVC Stream',
    progress: 12.0,
    status: 'failed',
    errorReason: 'Timestamp discontinuity — click Retry to remux',
  },
];

export function formatQueueBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  if (bytes >= GB) return `${(bytes / GB).toFixed(2)} GB`;
  return `${Math.max(1, Math.round(bytes / MB))} MB`;
}

export function formatQueueDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '00:00';
  const clamped = Math.max(0, Math.ceil(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function getEncoderThroughputBytesPerSec(
  config: WorkbenchConfig,
  pipelineName: string
): number {
  const isNvenc = pipelineName !== 'CPU' && config.encoder === 'NVIDIA NVENC';
  const isFastPath = pipelineName.includes('FAST');
  const baseMbPerSec = isNvenc ? (isFastPath ? 46 : 31) : 9.5;
  const presetMult =
    config.preset === 'Fast' ? 1.25 : config.preset === 'Best' ? 0.72 : 1.0;
  const subtitleMult = config.subtitleMode === 'Burn in' ? 0.68 : 1.0;
  return baseMbPerSec * presetMult * subtitleMult * MB;
}

function estimateRemainingSec(item: BatchQueueItem, bytesPerSec: number): number {
  if (item.status === 'completed' || item.status === 'failed') return 0;
  const remainingFraction = Math.max(0, 1 - item.progress / 100);
  return (item.sizeBytes * remainingFraction) / Math.max(MB, bytesPerSec);
}

function estimateOutputBytes(item: BatchQueueItem, config: WorkbenchConfig): number {
  // Quality-relative compression factor tuned around CQ/CRF 20 -> ~0.34x 4K HEVC or ~0.58x 1080p
  const crfFactor = Math.pow(0.89, config.quality - 20);
  const resFactor = item.width && item.width >= 3000 ? 0.34 : 0.62;
  const audioBoost =
    config.audioMode === 'Convert and keep the original'
      ? 1.14
      : config.audioFormat === 'DTS'
      ? 1.09
      : 1.0;
  return Math.max(8 * MB, Math.round(item.sizeBytes * resFactor * crfFactor * audioBoost));
}

function copyTextSafe(text: string, onDone: () => void): void {
  const fallback = () => {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      if (document.execCommand('copy')) onDone();
      document.body.removeChild(ta);
    } catch {
      // Clipboard unavailable
    }
  };
  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).then(onDone).catch(fallback);
  } else {
    fallback();
  }
}

function detectContainer(name: string): string {
  const match = /\.([a-z0-9]{2,5})$/i.exec(name);
  return match ? match[1].toUpperCase() : 'VIDEO';
}

function StatusBadge({ status, isCpu }: { status: QueueItemStatus; isCpu: boolean }) {
  if (status === 'converting') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 rounded-[5px] border px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] whitespace-nowrap ${
          isCpu
            ? 'border-[#FFB000]/50 bg-[#FFB000]/15 text-[#FFD275]'
            : 'border-white/40 bg-white/12 text-white'
        }`}
      >
        <Loader2 className="w-2.5 h-2.5 animate-spin shrink-0" aria-hidden="true" />
        Converting
      </span>
    );
  }
  if (status === 'completed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-emerald-400/35 bg-emerald-500/12 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-emerald-200 whitespace-nowrap">
        <CheckCircle2 className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
        Completed
      </span>
    );
  }
  if (status === 'paused') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-amber-200 whitespace-nowrap">
        <Pause className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
        Paused
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-rose-400/40 bg-rose-500/14 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-rose-200 whitespace-nowrap">
        <AlertCircle className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
        Failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-[5px] border border-white/15 bg-white/[0.04] px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-[#BFC8D4] whitespace-nowrap">
      <Clock className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
      Queued
    </span>
  );
}

export function BatchQueueTable({
  items,
  setItems,
  config,
  pipelineName,
  targetResolution,
  audioSummary,
  isSimulating,
  onSyncSimulating,
}: BatchQueueTableProps) {
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const [draggingRowId, setDraggingRowId] = useState<string | null>(null);
  const [dropTargetRowId, setDropTargetRowId] = useState<string | null>(null);
  const [inspectedRowId, setInspectedRowId] = useState<string | null>(null);
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'info' | 'warn'; text: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'queued' | 'done' | 'issues'>('all');
  const [sortBy, setSortBy] = useState<'added' | 'name' | 'size' | 'status'>('added');
  const [deletedUndo, setDeletedUndo] = useState<{ item: BatchQueueItem; index: number } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const queueJsonInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const noticeTimerRef = useRef<number | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const idCounterRef = useRef(1);

  const isCpu = pipelineName === 'CPU';
  const throughputBps = useMemo(
    () => getEncoderThroughputBytesPerSec(config, pipelineName),
    [config, pipelineName]
  );

  const pushNotice = (text: string, kind: 'info' | 'warn' = 'info') => {
    setNotice({ kind, text });
    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setNotice(null), 3200);
  };

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    };
  }, []);

  const hasConverting = items.some((it) => it.status === 'converting');
  const hasQueued = items.some((it) => it.status === 'queued');

  const addVideoFiles = (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const accepted: { item: BatchQueueItem; file: File }[] = [];
    let skipped = 0;

    for (const file of files) {
      const looksLikeVideo =
        file.type.startsWith('video/') || VIDEO_EXT_RE.test(file.name);
      if (!looksLikeVideo) {
        skipped += 1;
        continue;
      }
      const id = `file-${Date.now()}-${idCounterRef.current++}`;
      const sizeBytes = file.size > 0 ? file.size : Math.round(1.4 * GB);
      accepted.push({
        file,
        item: {
          id,
          filename: file.name,
          sizeBytes,
          container: detectContainer(file.name),
          sourceLabel: 'Probing…',
          metadataNote: 'Reading container metadata locally',
          progress: 0,
          status: 'queued',
        },
      });
    }

    if (accepted.length > 0) {
      void playPs5Sound('select');
      setItems((prev) => {
        const merged = [...prev, ...accepted.map((a) => a.item)];
        const alreadyRunning = merged.some((it) => it.status === 'converting');
        if (!alreadyRunning && isSimulating) {
          const firstQueued = merged.findIndex((it) => it.status === 'queued');
          if (firstQueued !== -1) {
            merged[firstQueued] = { ...merged[firstQueued], status: 'converting' };
          }
        }
        return merged;
      });
      pushNotice(
        `Added ${accepted.length} file${accepted.length === 1 ? '' : 's'} — inspecting local metadata${
          skipped > 0 ? ` (${skipped} non-video skipped)` : ''
        }.`,
        skipped > 0 ? 'warn' : 'info'
      );

      // Probe real browser-readable video dimensions and duration locally (zero uploads)
      for (const { item, file } of accepted) {
        void probeLocalVideoFile(file).then((meta) => {
          setItems((prev) =>
            prev.map((row) =>
              row.id === item.id
                ? {
                    ...row,
                    width: meta.width,
                    height: meta.height,
                    durationSec: meta.durationSec,
                    sourceLabel: meta.sourceLabel,
                    metadataNote: meta.metadataNote,
                  }
                : row
            )
          );
        });
      }
    } else if (skipped > 0) {
      void playPs5Sound('error');
      pushNotice('Skipped unsupported file(s). Drop MKV, MP4, MOV, AVI, or TS videos.', 'warn');
    }
  };

  const handleFileInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) addVideoFiles(e.target.files);
    e.target.value = '';
  };

  const isExternalFileDrag = (e: DragEvent) =>
    !e.dataTransfer.types.includes(ROW_DRAG_MIME) &&
    Array.from(e.dataTransfer.types).includes('Files');

  const handleZoneDragEnter = (e: DragEvent<HTMLDivElement>) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsFileDragOver(true);
  };

  const handleZoneDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleZoneDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setIsFileDragOver(false);
  };

  const handleZoneDrop = (e: DragEvent<HTMLDivElement>) => {
    if (!isExternalFileDrag(e)) return;
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsFileDragOver(false);
    addVideoFiles(e.dataTransfer.files);
  };

  const handleRowDragStart = (e: DragEvent<HTMLTableRowElement>, rowId: string) => {
    setDraggingRowId(rowId);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(ROW_DRAG_MIME, rowId);
    e.dataTransfer.setData('text/plain', rowId);
  };

  const handleRowDragOver = (e: DragEvent<HTMLTableRowElement>, targetId: string) => {
    if (!draggingRowId && !e.dataTransfer.types.includes(ROW_DRAG_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (targetId !== draggingRowId) setDropTargetRowId(targetId);
  };

  const handleRowDrop = (e: DragEvent<HTMLTableRowElement>, targetId: string) => {
    const sourceId = draggingRowId || e.dataTransfer.getData(ROW_DRAG_MIME);
    if (!sourceId || sourceId === targetId) {
      setDraggingRowId(null);
      setDropTargetRowId(null);
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    setItems((prev) => {
      const fromIdx = prev.findIndex((it) => it.id === sourceId);
      const toIdx = prev.findIndex((it) => it.id === targetId);
      if (fromIdx === -1 || toIdx === -1) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
    void playPs5Sound('nav');
    pushNotice('Reordered conversion priority.');
    setDraggingRowId(null);
    setDropTargetRowId(null);
  };

  const handleRowDragEnd = () => {
    setDraggingRowId(null);
    setDropTargetRowId(null);
  };

  const handleToggleItemPause = (id: string) => {
    void playPs5Sound('select');
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (!target) return prev;
      if (target.status === 'converting') {
        const next = prev.map((it) =>
          it.id === id ? { ...it, status: 'paused' as const } : it
        );
        const nextQueued = next.findIndex((it) => it.status === 'queued');
        if (nextQueued !== -1 && isSimulating) {
          next[nextQueued] = { ...next[nextQueued], status: 'converting' };
        }
        return next;
      }
      if (target.status === 'paused' || target.status === 'queued') {
        const alreadyConverting = prev.some((it) => it.status === 'converting');
        return prev.map((it) =>
          it.id === id
            ? { ...it, status: alreadyConverting ? ('queued' as const) : ('converting' as const) }
            : it
        );
      }
      return prev;
    });
  };

  const handleRetryItem = (id: string) => {
    void playPs5Sound('select');
    setItems((prev) => {
      const hasActive = prev.some((it) => it.status === 'converting');
      return prev.map((it) =>
        it.id === id
          ? {
              ...it,
              progress: 0,
              errorReason: undefined,
              status: hasActive ? ('queued' as const) : ('converting' as const),
            }
          : it
      );
    });
    pushNotice('Item reset and returned to queue.');
  };

  const handleRemoveItem = (id: string) => {
    void playPs5Sound('back');
    setItems((prev) => {
      const idx = prev.findIndex((it) => it.id === id);
      if (idx === -1) return prev;
      const removed = prev[idx];
      setDeletedUndo({ item: removed, index: idx });
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = window.setTimeout(() => setDeletedUndo(null), 6500);
      const filtered = prev.filter((it) => it.id !== id);
      if (!filtered.some((it) => it.status === 'converting') && isSimulating) {
        const nextQueued = filtered.findIndex((it) => it.status === 'queued');
        if (nextQueued !== -1) {
          filtered[nextQueued] = { ...filtered[nextQueued], status: 'converting' };
        }
      }
      return filtered;
    });
  };

  const handleUndoDelete = () => {
    if (!deletedUndo) return;
    void playPs5Sound('select');
    const snap = deletedUndo;
    setDeletedUndo(null);
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current);
    setItems((prev) => {
      const next = [...prev];
      next.splice(Math.min(snap.index, next.length), 0, snap.item);
      return next;
    });
    pushNotice(`Restored ${snap.item.filename}.`);
  };

  const handleExportBatchScript = () => {
    if (items.length === 0) return;
    void playPs5Sound('complete');
    const shQuote = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;
    const lines = [
      '#!/usr/bin/env bash',
      '# Generated by IV300 Converter v2.6.0 Batch Conversion Queue',
      'set -euo pipefail',
      '',
      ...items.map((it) => {
        const itemCfg: WorkbenchConfig = {
          ...config,
          srcWidth: it.width ?? config.srcWidth,
          srcHeight: it.height ?? config.srcHeight,
          srcHdr: /hdr/i.test(`${it.sourceLabel} ${it.metadataNote}`) ? true : config.srcHdr,
        };
        const pipe =
          buildPipelinePreview(itemCfg).find((p) => p.available) ??
          buildPipelinePreview(itemCfg)[buildPipelinePreview(itemCfg).length - 1];
        const parsed = parsePlexMediaName(it.filename);
        const outFile = parsed.relativePath.split('/').pop() || 'output.mkv';
        const outTarget = config.plexLayout ? parsed.relativePath : outFile;
        const outDir = outTarget.includes('/')
          ? outTarget.slice(0, outTarget.lastIndexOf('/'))
          : '.';
        const cmd = pipe.command
          .replace('"input.mkv"', shQuote(it.filename))
          .replace('"output.mkv"', shQuote(outTarget));
        return `mkdir -p ${shQuote(outDir)}\n${cmd}`;
      }),
      '',
    ];
    const scriptContent = lines.join('\n');
    const bridge = typeof window !== 'undefined' ? window.iv300Desktop : undefined;
    if (bridge?.isElectron) {
      void bridge.exportFile({
        suggestedName: 'iv300-batch-convert.sh',
        content: scriptContent,
        extension: '.sh',
      });
      pushNotice(`Exporting batch FFmpeg script (${items.length} job${items.length === 1 ? '' : 's'})…`);
      return;
    }
    const blob = new Blob([scriptContent], { type: 'text/x-shellscript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'iv300-batch-convert.sh';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    pushNotice(`Downloaded iv300-batch-convert.sh (${items.length} job${items.length === 1 ? '' : 's'}).`);
  };

  const handleExportQueueJson = () => {
    if (items.length === 0) return;
    void playPs5Sound('complete');
    const payload = JSON.stringify(
      {
        schemaVersion: 1,
        appName: 'IV300 Converter',
        appVersion: '2.6.0',
        exportedAt: new Date().toISOString(),
        items,
      },
      null,
      2
    );
    const bridge = typeof window !== 'undefined' ? window.iv300Desktop : undefined;
    if (bridge?.isElectron) {
      void bridge.exportFile({
        suggestedName: 'iv300-queue.queue.json',
        content: payload,
        extension: '.json',
      });
      pushNotice(`Saving queue session (${items.length} items)…`);
      return;
    }
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'iv300-queue.queue.json';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    pushNotice(`Exported queue backup (${items.length} items).`);
  };

  const handleImportQueueJson = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(typeof reader.result === 'string' ? reader.result : '');
        const rawList = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.items) ? parsed.items : null;
        if (!rawList) throw new Error('Invalid queue JSON');
        const restored: BatchQueueItem[] = [];
        for (const entry of rawList) {
          if (typeof entry === 'string' && entry.trim()) {
            const name = entry.split(/[\\/]/).pop() || entry;
            restored.push({
              id: `restored-${Date.now()}-${idCounterRef.current++}`,
              filename: name,
              sizeBytes: Math.round(1.5 * GB),
              container: detectContainer(name),
              sourceLabel: 'Restored',
              metadataNote: 'Loaded from queue session JSON',
              progress: 0,
              status: 'queued',
            });
          } else if (entry && typeof entry === 'object' && typeof entry.filename === 'string') {
            restored.push({
              id: typeof entry.id === 'string' ? entry.id : `restored-${Date.now()}-${idCounterRef.current++}`,
              filename: entry.filename,
              sizeBytes: typeof entry.sizeBytes === 'number' && entry.sizeBytes > 0 ? entry.sizeBytes : Math.round(1.5 * GB),
              container: typeof entry.container === 'string' ? entry.container : detectContainer(entry.filename),
              sourceLabel: typeof entry.sourceLabel === 'string' ? entry.sourceLabel : 'Restored',
              metadataNote: typeof entry.metadataNote === 'string' ? entry.metadataNote : 'Loaded from queue backup',
              progress: typeof entry.progress === 'number' ? Math.max(0, Math.min(100, entry.progress)) : 0,
              status:
                entry.status === 'queued' ||
                entry.status === 'converting' ||
                entry.status === 'paused' ||
                entry.status === 'completed' ||
                entry.status === 'failed'
                  ? entry.status
                  : 'queued',
              width: typeof entry.width === 'number' ? entry.width : undefined,
              height: typeof entry.height === 'number' ? entry.height : undefined,
              durationSec: typeof entry.durationSec === 'number' ? entry.durationSec : undefined,
            });
          }
        }
        if (restored.length === 0) throw new Error('No valid queue items found');
        void playPs5Sound('complete');
        setItems(restored);
        pushNotice(`Restored ${restored.length} item${restored.length === 1 ? '' : 's'} from ${file.name}.`);
      } catch {
        void playPs5Sound('error');
        pushNotice(`Could not parse queue session: ${file.name}`, 'warn');
      }
    };
    reader.readAsText(file, 'utf-8');
  };

  const handleToggleBatch = () => {
    void playPs5Sound('select');
    if (isSimulating && hasConverting) {
      onSyncSimulating?.(false);
      pushNotice('Batch queue paused.');
      return;
    }
    if (!hasConverting && hasQueued) {
      setItems((prev) => {
        const idx = prev.findIndex((it) => it.status === 'queued');
        if (idx === -1) return prev;
        return prev.map((it, i) => (i === idx ? { ...it, status: 'converting' } : it));
      });
    }
    onSyncSimulating?.(true);
    pushNotice('Batch queue running.');
  };

  const handleClearCompleted = () => {
    const count = items.filter((it) => it.status === 'completed').length;
    if (count === 0) return;
    void playPs5Sound('back');
    setItems((prev) => prev.filter((it) => it.status !== 'completed'));
    pushNotice(`Cleared ${count} completed item${count === 1 ? '' : 's'}.`);
  };

  const handleRestoreSamples = () => {
    void playPs5Sound('select');
    setItems(INITIAL_QUEUE.map((it) => ({ ...it })));
    pushNotice('Restored sample HT-IV300 batch queue.');
  };

  const completedCount = items.filter((it) => it.status === 'completed').length;
  const failedCount = items.filter((it) => it.status === 'failed').length;
  const convertingCount = items.filter((it) => it.status === 'converting').length;
  const totalBytes = items.reduce((acc, it) => acc + it.sizeBytes, 0);
  const doneBytes = items.reduce(
    (acc, it) =>
      acc + (it.status === 'completed' ? it.sizeBytes : it.sizeBytes * (it.progress / 100)),
    0
  );
  const overallPct = totalBytes > 0 ? Math.min(100, (doneBytes / totalBytes) * 100) : 0;
  const totalEtaSec = items.reduce(
    (acc, it) => acc + estimateRemainingSec(it, throughputBps),
    0
  );

  const projectedOutBytes = useMemo(
    () => items.reduce((acc, it) => acc + estimateOutputBytes(it, config), 0),
    [items, config]
  );
  const hasFat32Overflow = useMemo(
    () => items.some((it) => estimateOutputBytes(it, config) > 4 * GB),
    [items, config]
  );

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = items.filter((it) => {
      if (statusFilter === 'queued' && it.status !== 'queued' && it.status !== 'converting' && it.status !== 'paused') {
        return false;
      }
      if (statusFilter === 'done' && it.status !== 'completed') return false;
      if (statusFilter === 'issues' && it.status !== 'failed') return false;
      if (!q) return true;
      return `${it.filename} ${it.sourceLabel} ${it.metadataNote}`.toLowerCase().includes(q);
    });
    if (sortBy === 'added') return filtered;
    const rank = (s: QueueItemStatus) =>
      s === 'converting' ? 0 : s === 'queued' ? 1 : s === 'paused' ? 2 : s === 'failed' ? 3 : 4;
    return [...filtered].sort((a, b) => {
      if (sortBy === 'name') return a.filename.localeCompare(b.filename);
      if (sortBy === 'size') return b.sizeBytes - a.sizeBytes;
      return rank(a.status) - rank(b.status);
    });
  }, [items, searchQuery, statusFilter, sortBy]);

  return (
    <section
      aria-label="Batch conversion queue"
      onDragEnter={handleZoneDragEnter}
      onDragOver={handleZoneDragOver}
      onDragLeave={handleZoneDragLeave}
      onDrop={handleZoneDrop}
      className={`apple-glass-subtle rounded-[18px] p-4 sm:p-5 border transition-colors ${
        isFileDragOver
          ? 'border-white/75 bg-white/[0.06] ring-1 ring-white/40'
          : 'border-white/12'
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,.mkv,.mp4,.mov,.avi,.m4v,.webm,.ts,.m2ts,.wmv,.flv,.mpg,.mpeg"
        onChange={handleFileInputChange}
        className="sr-only"
      />

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3.5 border-b border-white/10">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[13px] font-semibold tracking-[-0.01em] theme-text-primary">
              Batch Conversion Queue
            </h3>
            <span className="font-mono text-[10px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-[4px] border border-white/12 bg-black/40 theme-text-secondary tabular-nums">
              {items.length} file{items.length === 1 ? '' : 's'}
            </span>
            {convertingCount > 0 && (
              <span
                className={`font-mono text-[10px] uppercase tracking-[0.06em] tabular-nums ${
                  isCpu ? 'text-[#FFB000]' : 'text-white'
                }`}
              >
                {convertingCount} active
              </span>
            )}
            {failedCount > 0 && (
              <span className="font-mono text-[10px] uppercase tracking-[0.06em] text-rose-300 tabular-nums">
                {failedCount} failed
              </span>
            )}
          </div>
          <p className="text-[11px] theme-text-muted tabular-nums">
            Drop local videos to inspect real metadata &amp; queue · Saved locally · Total ETA{' '}
            <span className="font-mono text-[#E8EEF5]">
              {totalEtaSec > 0 ? formatQueueDuration(totalEtaSec) : '00:00'}
            </span>{' '}
            · {(throughputBps / MB).toFixed(1)} MB/s est.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="sony-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] cursor-pointer"
          >
            <Upload className="w-3 h-3" aria-hidden="true" />
            Add Files
          </button>

          <button
            type="button"
            onClick={handleToggleBatch}
            disabled={items.length === 0 || (!hasConverting && !hasQueued)}
            className="sony-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            {isSimulating && hasConverting ? (
              <>
                <Pause className="w-3 h-3" aria-hidden="true" />
                Pause Batch
              </>
            ) : (
              <>
                <Play className="w-3 h-3" aria-hidden="true" />
                Start Batch
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleClearCompleted}
            disabled={completedCount === 0}
            className="sony-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            Clear Done
          </button>
          <button
            type="button"
            disabled={items.length === 0}
            onClick={handleExportBatchScript}
            className="sony-btn-secondary inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Terminal className="w-3 h-3" aria-hidden="true" />
            Batch .sh
          </button>
          <input
            ref={queueJsonInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportQueueJson}
            className="sr-only"
          />
          <button
            type="button"
            disabled={items.length === 0}
            onClick={handleExportQueueJson}
            title="Backup queue session (.queue.json)"
            className="sony-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Download className="w-3 h-3" aria-hidden="true" />
            <span className="hidden sm:inline">Backup</span>
          </button>
          <button
            type="button"
            onClick={() => queueJsonInputRef.current?.click()}
            title="Restore queue session (.queue.json)"
            className="sony-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] cursor-pointer"
          >
            <Upload className="w-3 h-3" aria-hidden="true" />
            <span className="hidden sm:inline">Restore</span>
          </button>
        </div>
      </div>

      {/* USB Preflight Summary + Search / Filter / Sort */}
      <div className="py-2.5 space-y-2.5">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[140px] h-[4px] rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full w-full origin-left will-change-transform transition-transform duration-300 ${
                isCpu ? 'bg-[#FFB000]' : 'bg-white'
              }`}
              style={{ transform: `scaleX(${(overallPct / 100).toFixed(4)})` }}
            />
          </div>
          <span className="font-mono text-[10.5px] tabular-nums theme-text-secondary shrink-0">
            {overallPct.toFixed(1)}% ({completedCount}/{items.length})
          </span>
          <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-[4px] border border-white/12 bg-black/40 theme-text-secondary tabular-nums">
            Est. Out: {(projectedOutBytes / GB).toFixed(2)} GB
          </span>
          <span
            className={`font-mono text-[9.5px] uppercase tracking-[0.06em] px-1.5 py-0.5 rounded-[4px] border ${
              hasFat32Overflow
                ? 'border-amber-400/35 bg-amber-500/12 text-amber-200'
                : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'
            }`}
          >
            {hasFat32Overflow ? 'exFAT / NTFS Recommended (>4 GB file)' : 'FAT32 Safe'}
          </span>
        </div>

        {items.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-3.5 h-3.5 theme-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search queue files..."
                aria-label="Search queue files"
                className="w-full rounded-[8px] border border-white/12 bg-black/45 pl-8 pr-3 py-1 text-[11.5px] theme-text-primary placeholder:text-[#6E7887] focus:outline-none focus:border-white/40"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'queued', label: 'Queued' },
                  { id: 'done', label: 'Done' },
                  { id: 'issues', label: 'Issues' },
                ] as const
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    void playPs5Sound('nav');
                    setStatusFilter(chip.id);
                  }}
                  className={`font-mono text-[10px] px-2 py-1 rounded-[6px] border cursor-pointer transition-colors ${
                    statusFilter === chip.id
                      ? 'border-white/60 bg-white/14 text-white'
                      : 'border-white/10 bg-black/40 theme-text-muted hover:text-white'
                  }`}
                >
                  {chip.label}
                </button>
              ))}
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                aria-label="Sort queue items"
                className="rounded-[6px] border border-white/12 bg-black/60 px-2 py-1 font-mono text-[10px] theme-text-secondary focus:outline-none focus:border-white/40 cursor-pointer"
              >
                <option value="added">Sort: Added</option>
                <option value="name">Sort: Name</option>
                <option value="size">Sort: Size</option>
                <option value="status">Sort: Status</option>
              </select>
            </div>
          </div>
        )}
      </div>

      {deletedUndo && (
        <div
          role="status"
          className="mb-3 rounded-[8px] border border-white/20 bg-white/[0.08] px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono text-white"
        >
          <span className="truncate">Removed {deletedUndo.item.filename}</span>
          <button
            type="button"
            onClick={handleUndoDelete}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border border-white/30 bg-white/15 hover:bg-white/25 cursor-pointer shrink-0"
          >
            <Undo2 className="w-3 h-3" aria-hidden="true" />
            Undo
          </button>
        </div>
      )}

      {isFileDragOver && (
        <div className="mb-3 rounded-[10px] border border-dashed border-white/60 bg-white/[0.08] px-4 py-3 text-center text-[12px] font-medium text-white">
          Release to probe metadata &amp; add video files to the queue
        </div>
      )}

      {notice && (
        <div
          role="status"
          className={`mb-3 rounded-[8px] border px-3 py-1.5 text-[11px] font-mono ${
            notice.kind === 'warn'
              ? 'border-amber-400/35 bg-amber-500/10 text-amber-200'
              : 'border-white/15 bg-white/[0.05] text-[#D4DCE6]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-[12px] border border-dashed border-white/15 bg-black/35 px-4 py-8 text-center space-y-3">
          <FileVideo className="w-6 h-6 mx-auto text-[#7E8898]" aria-hidden="true" />
          <div className="text-[12.5px] theme-text-secondary">
            Queue is empty — drag &amp; drop video files here or click Add Files.
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="sony-btn-primary px-3.5 py-1.5 text-[11.5px] cursor-pointer"
            >
              Add Videos
            </button>
            <button
              type="button"
              onClick={handleRestoreSamples}
              className="sony-btn-secondary px-3 py-1.5 text-[11.5px] cursor-pointer"
            >
              Load Sample Queue
            </button>
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-[12px] border border-white/10 bg-black/45">
          <table className="w-full min-w-[680px] border-collapse text-left">
            <thead>
              <tr className="border-b border-white/10 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#7E8898]">
                <th scope="col" className="w-12 py-2.5 pl-3 pr-1">
                  #
                </th>
                <th scope="col" className="py-2.5 px-2">
                  File &amp; Detected Metadata
                </th>
                <th scope="col" className="w-44 py-2.5 px-2">
                  Progress
                </th>
                <th scope="col" className="w-24 py-2.5 px-2 text-right">
                  ETA
                </th>
                <th scope="col" className="w-32 py-2.5 px-2">
                  Status
                </th>
                <th scope="col" className="w-28 py-2.5 pl-2 pr-3 text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07]">
              {visibleItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-[11.5px] font-mono theme-text-muted">
                    No queue items match the current search or filter.
                  </td>
                </tr>
              ) : (
                visibleItems.map((item, idx) => {
                const etaSec = estimateRemainingSec(item, throughputBps);
                const estOutBytes = estimateOutputBytes(item, config);
                const overFat32 = estOutBytes > 4 * GB;
                const isDragging = draggingRowId === item.id;
                const isDropTarget = dropTargetRowId === item.id;
                const isExpanded = inspectedRowId === item.id;
                const etaText =
                  item.status === 'completed'
                    ? 'Done'
                    : item.status === 'failed'
                    ? '--'
                    : item.status === 'paused'
                    ? `~${formatQueueDuration(etaSec)}`
                    : !isSimulating && item.status === 'converting'
                    ? 'Paused'
                    : formatQueueDuration(etaSec);

                const itemCommand = isExpanded
                  ? (() => {
                      const itemCfg: WorkbenchConfig = {
                        ...config,
                        srcWidth: item.width ?? config.srcWidth,
                        srcHeight: item.height ?? config.srcHeight,
                        srcHdr: /hdr|dv|dovi/i.test(item.filename) || config.srcHdr,
                      };
                      const list = buildPipelinePreview(itemCfg);
                      const chosen = list.find((p) => p.available) ?? list[list.length - 1];
                      const plex = parsePlexMediaName(item.filename);
                      const outFile = plex.relativePath.split('/').pop() || 'output.mkv';
                      return {
                        pipeline: chosen.name,
                        plexPath: plex.relativePath,
                        cmd: chosen.command
                          .replace('input.mkv', `"${item.filename}"`)
                          .replace('output.mkv.part', `"${outFile}.part"`),
                      };
                    })()
                  : null;

                return (
                  <Fragment key={item.id}>
                    <tr
                      draggable
                      onDragStart={(e) => handleRowDragStart(e, item.id)}
                      onDragOver={(e) => handleRowDragOver(e, item.id)}
                      onDrop={(e) => handleRowDrop(e, item.id)}
                      onDragEnd={handleRowDragEnd}
                      className={`group transition-colors ${
                        isDragging
                          ? 'opacity-40 bg-white/[0.04]'
                          : isDropTarget
                          ? 'bg-white/[0.08] shadow-[inset_0_2px_0_rgba(255,255,255,0.85)]'
                          : isExpanded
                          ? 'bg-white/[0.04]'
                          : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <td className="py-2.5 pl-3 pr-1 align-middle">
                        <div className="inline-flex items-center gap-1 text-[#6E7785] group-hover:text-[#BFC8D4]">
                          <GripVertical
                            className="w-3.5 h-3.5 cursor-grab active:cursor-grabbing shrink-0"
                            aria-label={`Drag to reorder ${item.filename}`}
                          />
                          <span className="font-mono text-[10px] tabular-nums w-4">
                            {idx + 1}
                          </span>
                        </div>
                      </td>

                      <td className="py-2.5 px-2 align-middle max-w-[300px]">
                        <div
                          className="truncate text-[12px] font-medium text-[#F2F5F8]"
                          title={item.filename}
                        >
                          {item.filename}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] text-[#7E8898] tabular-nums">
                          <span>{item.container}</span>
                          <span>·</span>
                          <span>{formatQueueBytes(item.sizeBytes)}</span>
                          <span>·</span>
                          <span>{item.sourceLabel}</span>
                          {item.durationSec ? (
                            <>
                              <span>·</span>
                              <span>{formatMediaDuration(item.durationSec)}</span>
                            </>
                          ) : null}
                          <span>→</span>
                          <span className="text-[#BFC8D4]">
                            {targetResolution} · ~{formatQueueBytes(estOutBytes)}
                          </span>
                          {overFat32 && (
                            <span
                              className="rounded-[4px] border border-amber-400/40 bg-amber-500/12 px-1 py-0 text-[9px] uppercase text-amber-200"
                              title="Exceeds FAT32 4 GB single-file limit — use exFAT/NTFS or raise CQ"
                            >
                              &gt;4GB FAT32
                            </span>
                          )}
                        </div>
                        {item.status === 'failed' && item.errorReason && (
                          <div className="mt-0.5 font-mono text-[9.5px] text-rose-300/90 truncate">
                            {item.errorReason}
                          </div>
                        )}
                        {item.status !== 'failed' && item.metadataNote && (
                          <div className="mt-0.5 font-mono text-[9.5px] text-[#6E7785] truncate">
                            {item.metadataNote}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-2 align-middle">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between font-mono text-[10px] tabular-nums">
                            <span className="text-[#9AA3AE]">
                              {item.status === 'completed'
                                ? '100%'
                                : `${item.progress.toFixed(1)}%`}
                            </span>
                            <span className="text-[#6E7785]">
                              {formatQueueBytes(item.sizeBytes * (item.progress / 100))}
                            </span>
                          </div>
                          <div className="h-[4px] w-full rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full w-full origin-left will-change-transform transition-transform duration-200 ${
                                item.status === 'completed'
                                  ? 'bg-emerald-400'
                                  : item.status === 'failed'
                                  ? 'bg-rose-400'
                                  : item.status === 'paused'
                                  ? 'bg-amber-400'
                                  : item.status === 'converting'
                                  ? isCpu
                                    ? 'bg-[#FFB000]'
                                    : 'bg-white'
                                  : 'bg-white/30'
                              }`}
                              style={{
                                transform: `scaleX(${Math.min(1, Math.max(0, item.progress / 100)).toFixed(4)})`,
                              }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="py-2.5 px-2 align-middle text-right font-mono text-[11px] tabular-nums text-[#E8EEF5]">
                        {etaText}
                      </td>

                      <td className="py-2.5 px-2 align-middle">
                        <StatusBadge status={item.status} isCpu={isCpu} />
                      </td>

                      <td className="py-2.5 pl-2 pr-3 align-middle text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              void playPs5Sound('nav');
                              setInspectedRowId((cur) => (cur === item.id ? null : item.id));
                            }}
                            aria-expanded={isExpanded}
                            aria-label={`Inspect FFmpeg command for ${item.filename}`}
                            title="Inspect FFmpeg command"
                            className={`w-6 h-6 rounded-[6px] border inline-flex items-center justify-center cursor-pointer transition-colors ${
                              isExpanded
                                ? 'border-white bg-white text-[#040507]'
                                : 'border-white/12 bg-white/[0.03] text-[#BFC8D4] hover:text-white hover:border-white/35'
                            }`}
                          >
                            <Terminal className="w-3 h-3" aria-hidden="true" />
                          </button>

                          {(item.status === 'converting' ||
                            item.status === 'paused' ||
                            item.status === 'queued') && (
                            <button
                              type="button"
                              onClick={() => handleToggleItemPause(item.id)}
                              aria-label={
                                item.status === 'converting'
                                  ? `Pause ${item.filename}`
                                  : `Resume or prioritize ${item.filename}`
                              }
                              title={item.status === 'converting' ? 'Pause' : 'Resume / Queue'}
                              className="w-6 h-6 rounded-[6px] border border-white/12 bg-white/[0.03] inline-flex items-center justify-center text-[#BFC8D4] hover:text-white hover:border-white/35 cursor-pointer"
                            >
                              {item.status === 'converting' ? (
                                <Pause className="w-3 h-3" aria-hidden="true" />
                              ) : (
                                <Play className="w-3 h-3" aria-hidden="true" />
                              )}
                            </button>
                          )}
                          {(item.status === 'failed' || item.status === 'completed') && (
                            <button
                              type="button"
                              onClick={() => handleRetryItem(item.id)}
                              aria-label={`Retry ${item.filename}`}
                              title="Re-queue item"
                              className="w-6 h-6 rounded-[6px] border border-white/12 bg-white/[0.03] inline-flex items-center justify-center text-[#BFC8D4] hover:text-white hover:border-white/35 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(item.id)}
                            aria-label={`Remove ${item.filename} from queue`}
                            title="Remove"
                            className="w-6 h-6 rounded-[6px] border border-white/12 bg-white/[0.03] inline-flex items-center justify-center text-[#9AA3AE] hover:text-rose-300 hover:border-rose-400/40 cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>

                    {isExpanded && itemCommand && (
                      <tr className="bg-black/65">
                        <td colSpan={6} className="px-4 py-3 border-t border-white/[0.06]">
                          <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono">
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span className="text-white font-semibold">{itemCommand.pipeline}</span>
                                <span className="text-white/25">·</span>
                                <span className="text-[#9AA3AE] truncate">
                                  Output: <span className="text-[#E8EEF5]">{itemCommand.plexPath}</span>
                                </span>
                                <span className="text-white/25">·</span>
                                <span className={overFat32 ? 'text-amber-200' : 'text-emerald-300'}>
                                  {overFat32
                                    ? `~${formatQueueBytes(estOutBytes)} (exFAT/NTFS recommended)`
                                    : `~${formatQueueBytes(estOutBytes)} (FAT32 USB safe)`}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  copyTextSafe(itemCommand.cmd, () => {
                                    void playPs5Sound('select');
                                    setCopiedRowId(item.id);
                                    window.setTimeout(
                                      () => setCopiedRowId((c) => (c === item.id ? null : c)),
                                      1500
                                    );
                                  })
                                }
                                className="sony-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[10px] cursor-pointer shrink-0"
                              >
                                {copiedRowId === item.id ? (
                                  <>
                                    <Check className="w-3 h-3" aria-hidden="true" />
                                    Copied
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3 h-3" aria-hidden="true" />
                                    Copy Cmd
                                  </>
                                )}
                              </button>
                            </div>
                            <pre className="overflow-x-auto rounded-[8px] border border-white/10 bg-[#040507] px-3 py-2 font-mono text-[10.5px] leading-relaxed text-[#D4DCE6] whitespace-pre-wrap break-all">
                              {itemCommand.cmd}
                            </pre>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
