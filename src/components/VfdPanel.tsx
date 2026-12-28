import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { useThemePerf } from '../context/ThemePerfContext';
import { loadVfdPrefs, saveVfdPrefs, type StoredVfdPrefs } from '../utils/localPrefs';

interface VfdPanelProps {
  pipeline: string;
  isSimulating: boolean;
  onToggleSim: () => void;
  targetResolution: string;
  audioSummary: string;
  queueStatusLabel?: string;
}

type VisualizerMode = 'spectrum' | 'waveform';
type BandFocus = 'all' | 'sub' | 'mid' | 'high' | 'custom';
type GainPreset = 0.7 | 1.0 | 1.35;
type PeakHoldMode = 'decay' | 'latch' | 'off';
type AudioSourceMode = 'synth' | 'mic' | 'file';

interface BandGains {
  sub: number;
  mid: number;
  high: number;
}

const CHANNELS = ['L', 'C', 'R', 'LS', 'LFE', 'RS'] as const;
const LED_BLOCKS = 32;
const LED_INDICES = Array.from({ length: LED_BLOCKS }, (_, i) => i);
const BAND_COUNT = 32;
const BAND_SEGMENTS = 14;
const WAVE_PEAK_BUCKETS = 64;
const FREQ_LABELS = ['32', '125', '500', '2K', '8K', '16K'] as const;
const BAND_PRESETS: Record<Exclude<BandFocus, 'custom'>, BandGains> = {
  all: { sub: 0.62, mid: 0.56, high: 0.32 },
  sub: { sub: 1.18, mid: 0.28, high: 0.08 },
  mid: { sub: 0.32, mid: 1.14, high: 0.34 },
  high: { sub: 0.14, mid: 0.36, high: 1.12 },
};
const BAND_OPTIONS: readonly { id: Exclude<BandFocus, 'custom'>; label: string; range: string }[] = [
  { id: 'all', label: 'All', range: 'FULL' },
  { id: 'sub', label: 'Sub', range: '32–250 HZ' },
  { id: 'mid', label: 'Mid', range: '250–4 KHZ' },
  { id: 'high', label: 'High', range: '4–16 KHZ' },
] as const;
const BAND_SLIDERS: readonly {
  key: keyof BandGains;
  label: string;
  freq: string;
  ariaLabel: string;
}[] = [
  { key: 'sub', label: 'Sub', freq: '32–250 Hz', ariaLabel: 'Sub bass reactivity' },
  { key: 'mid', label: 'Mid', freq: '250–4 kHz', ariaLabel: 'Mid frequency reactivity' },
  { key: 'high', label: 'High', freq: '4–16 kHz', ariaLabel: 'High frequency reactivity' },
] as const;
const GAIN_STEPS: readonly GainPreset[] = [0.7, 1.0, 1.35];
const PEAK_HOLD_STEPS: readonly PeakHoldMode[] = ['decay', 'latch', 'off'];
const PEAK_HOLD_LABELS: Record<PeakHoldMode, string> = {
  decay: 'Hold: Decay',
  latch: 'Hold: Latch',
  off: 'Hold: Off',
};

function customBandWeight(norm: number, gains: BandGains): number {
  const gSub = Math.exp(-Math.pow((norm - 0.1) / 0.26, 2));
  const gMid = Math.exp(-Math.pow((norm - 0.48) / 0.26, 2));
  const gHigh = Math.exp(-Math.pow((norm - 0.88) / 0.26, 2));
  const denom = Math.max(0.001, gSub + gMid + gHigh);
  const blended = (gSub * gains.sub + gMid * gains.mid + gHigh * gains.high) / denom;
  return Math.max(0.08, Math.min(1.5, blended * 1.45));
}

function toPeakDb(normAmp: number): string {
  if (normAmp <= 0.015) return 'PK -∞';
  const db = 20 * Math.log10(Math.min(1, normAmp));
  return `PK ${db <= -48 ? '-∞' : `${db.toFixed(1)}`} dB`;
}

const DEFAULT_VFD_PREFS: StoredVfdPrefs = {
  vizMode: 'waveform',
  bandFocus: 'all',
  bandGains: { ...BAND_PRESETS.all },
  gainPreset: 1.0,
  peakHoldMode: 'decay',
};

export function VfdPanel({
  pipeline,
  isSimulating,
  onToggleSim,
  targetResolution,
  audioSummary,
  queueStatusLabel,
}: VfdPanelProps) {
  const { presetSpec } = useThemePerf();
  const isStaticPerf = presetSpec.bgFrameCapFps === 0;
  const [initialPrefs] = useState<StoredVfdPrefs>(() => loadVfdPrefs(DEFAULT_VFD_PREFS));
  const [vizMode, setVizMode] = useState<VisualizerMode>(initialPrefs.vizMode);
  const [bandFocus, setBandFocus] = useState<BandFocus>(initialPrefs.bandFocus);
  const [bandGains, setBandGains] = useState<BandGains>(() => ({ ...initialPrefs.bandGains }));
  const [gainPreset, setGainPreset] = useState<GainPreset>(initialPrefs.gainPreset);
  const [peakHoldMode, setPeakHoldMode] = useState<PeakHoldMode>(initialPrefs.peakHoldMode);
  const [audioSource, setAudioSource] = useState<AudioSourceMode>('synth');
  const [audioFileName, setAudioFileName] = useState<string | null>(null);
  const [audioFilePlaying, setAudioFilePlaying] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [litBlocks, setLitBlocks] = useState(() =>
    Math.max(1, Math.round((64.8 / 100) * LED_BLOCKS))
  );

  // Persist VFD EQ, mode, gain, and peak-hold preferences
  useEffect(() => {
    saveVfdPrefs({ vizMode, bandFocus, bandGains, gainPreset, peakHoldMode });
  }, [vizMode, bandFocus, bandGains, gainPreset, peakHoldMode]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const peakDbRef = useRef<HTMLSpanElement>(null);
  const audioFileInputRef = useRef<HTMLInputElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const mediaElSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const timeDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);

  const audioSourceRef = useRef<AudioSourceMode>(audioSource);
  audioSourceRef.current = audioSource;
  const vizModeRef = useRef<VisualizerMode>(vizMode);
  vizModeRef.current = vizMode;
  const bandFocusRef = useRef<BandFocus>(bandFocus);
  bandFocusRef.current = bandFocus;
  const bandGainsRef = useRef<BandGains>(bandGains);
  bandGainsRef.current = bandGains;
  const gainRef = useRef<GainPreset>(gainPreset);
  gainRef.current = gainPreset;
  const peakHoldModeRef = useRef<PeakHoldMode>(peakHoldMode);
  peakHoldModeRef.current = peakHoldMode;

  const pctRef = useRef(64.8);
  const barRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const tickRef = useRef(0);
  const litRef = useRef(litBlocks);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const phaseRef = useRef(0);

  // Persistent FFT & waveform peak-hold buffers (zero React re-renders per frame)
  const bandsRef = useRef<Float32Array>(new Float32Array(BAND_COUNT));
  const peaksRef = useRef<Float32Array>(new Float32Array(BAND_COUNT));
  const peakHoldRef = useRef<Float32Array>(new Float32Array(BAND_COUNT));
  const waveUpperPeakRef = useRef<Float32Array>(new Float32Array(WAVE_PEAK_BUCKETS));
  const waveLowerPeakRef = useRef<Float32Array>(new Float32Array(WAVE_PEAK_BUCKETS));
  const wavePeakTimerRef = useRef<Float32Array>(new Float32Array(WAVE_PEAK_BUCKETS));
  const globalPeakRef = useRef(0);
  const globalPeakTimerRef = useRef(0);
  const globalPeakBucketRef = useRef(Math.floor(WAVE_PEAK_BUCKETS / 2));
  const globalPeakSignRef = useRef<1 | -1>(-1);

  const ensureAudioAnalyser = (): { ctx: AudioContext; analyser: AnalyserNode } | null => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (!analyserRef.current) {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.72;
      analyserRef.current = analyser;
      freqDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      timeDataRef.current = new Uint8Array(new ArrayBuffer(analyser.fftSize));
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    return { ctx, analyser: analyserRef.current };
  };

  const stopMicInput = () => {
    if (micSourceRef.current) {
      try {
        micSourceRef.current.disconnect();
      } catch {
        // Ignore disconnect error
      }
      micSourceRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
  };

  const stopFileAudio = (clearUrl = false) => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      if (clearUrl) {
        audioElRef.current.removeAttribute('src');
        audioElRef.current.load();
      }
    }
    if (clearUrl && audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    setAudioFilePlaying(false);
    if (clearUrl) setAudioFileName(null);
  };

  const handleSelectAudioSource = async (mode: AudioSourceMode) => {
    setAudioError(null);
    if (mode === 'synth') {
      stopMicInput();
      stopFileAudio(false);
      setAudioSource('synth');
      return;
    }
    if (mode === 'file') {
      stopMicInput();
      audioFileInputRef.current?.click();
      return;
    }
    // Live microphone input
    if (!navigator.mediaDevices?.getUserMedia) {
      setAudioError('Microphone API unavailable in this browser.');
      setAudioSource('synth');
      return;
    }
    stopFileAudio(false);
    const audioReady = ensureAudioAnalyser();
    if (!audioReady) {
      setAudioError('Web Audio API unavailable in this browser.');
      setAudioSource('synth');
      return;
    }
    try {
      stopMicInput();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      const src = audioReady.ctx.createMediaStreamSource(stream);
      // Connect strictly to analyser (not destination) to prevent speaker feedback
      src.connect(audioReady.analyser);
      micSourceRef.current = src;
      setAudioSource('mic');
      if (!isSimulating) onToggleSim();
    } catch {
      setAudioError('Microphone access denied or unavailable.');
      setAudioSource('synth');
    }
  };

  const handleAudioFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAudioError(null);
    const audioReady = ensureAudioAnalyser();
    if (!audioReady) {
      setAudioError('Web Audio API unavailable in this browser.');
      return;
    }
    stopMicInput();
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    audioUrlRef.current = url;
    if (!audioElRef.current) {
      audioElRef.current = new Audio();
      audioElRef.current.onended = () => setAudioFilePlaying(false);
      audioElRef.current.onpause = () => setAudioFilePlaying(false);
      audioElRef.current.onplay = () => setAudioFilePlaying(true);
    }
    const el = audioElRef.current;
    el.src = url;
    if (!mediaElSourceRef.current) {
      mediaElSourceRef.current = audioReady.ctx.createMediaElementSource(el);
      mediaElSourceRef.current.connect(audioReady.analyser);
      audioReady.analyser.connect(audioReady.ctx.destination);
    }
    setAudioFileName(file.name);
    setAudioSource('file');
    void el.play().catch(() => {
      setAudioError('Click play to start audio file playback.');
    });
    if (!isSimulating) onToggleSim();
  };

  const handleToggleFilePlay = () => {
    const el = audioElRef.current;
    if (!el) return;
    if (el.paused) {
      if (audioCtxRef.current?.state === 'suspended') {
        void audioCtxRef.current.resume().catch(() => {});
      }
      void el.play().catch(() => setAudioError('Unable to play selected audio file.'));
    } else {
      el.pause();
    }
  };

  // Cleanup Web Audio streams & object URLs on unmount
  useEffect(() => {
    return () => {
      stopMicInput();
      stopFileAudio(true);
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const isCpu = pipeline === 'CPU';
  const energyScale = audioSummary.includes('DTS')
    ? 1.0
    : audioSummary.includes('E-AC-3')
    ? 0.94
    : audioSummary.includes('AC-3')
    ? 0.88
    : 0.78;
  const energyScaleRef = useRef(energyScale);
  energyScaleRef.current = energyScale;
  const isCpuRef = useRef(isCpu);
  isCpuRef.current = isCpu;

  // Draw one frame of either the segmented VFD spectrum or dual-trace oscilloscope waveform
  const drawVisualizerFrame = (
    active: boolean,
    dt: number,
    phase: number,
    staticSnapshot = false
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(1, Math.floor(rect.width));
    const cssH = Math.max(1, Math.floor(rect.height));
    const dpr = Math.min(2, typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1);
    const targetW = Math.floor(cssW * dpr);
    const targetH = Math.floor(cssH * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const cpuMode = isCpuRef.current;
    const scale = energyScaleRef.current * gainRef.current;
    const focus = bandFocusRef.current;
    const gains = bandGainsRef.current;
    const holdMode = peakHoldModeRef.current;
    const mainRgb = cpuMode ? '255, 176, 0' : '255, 255, 255';
    const midRgb = cpuMode ? '224, 152, 24' : '191, 200, 212';
    const peakRgb = cpuMode ? '255, 224, 128' : '255, 255, 255';
    const bands = bandsRef.current;
    const peaks = peaksRef.current;
    const peakHold = peakHoldRef.current;

    // Subtle phosphor horizontal reference lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.055)';
    ctx.lineWidth = 1;
    for (let g = 1; g <= 3; g++) {
      const gy = Math.round((cssH / 4) * g) + 0.5;
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(cssW, gy);
      ctx.stroke();
    }

    if (vizModeRef.current === 'spectrum') {
      const gapX = Math.max(2, cssW < 360 ? 2 : 3);
      const barW = (cssW - gapX * (BAND_COUNT - 1)) / BAND_COUNT;
      const segGapY = 2;
      const usableH = cssH - 4;
      const segH = (usableH - segGapY * (BAND_SEGMENTS - 1)) / BAND_SEGMENTS;

      const liveAnalyser =
        audioSourceRef.current !== 'synth' && analyserRef.current && freqDataRef.current
          ? analyserRef.current
          : null;
      const liveFreq = liveAnalyser ? freqDataRef.current : null;
      if (liveAnalyser && liveFreq && active) {
        liveAnalyser.getByteFrequencyData(liveFreq);
      }

      for (let i = 0; i < BAND_COUNT; i++) {
        const norm = i / (BAND_COUNT - 1);
        let targetVal = 0.03;

        if (active) {
          const weight = customBandWeight(norm, gains);
          if (liveFreq) {
            const binIdx = Math.min(
              liveFreq.length - 1,
              Math.floor(Math.pow(norm, 1.35) * (liveFreq.length - 1))
            );
            const nextIdx = Math.min(liveFreq.length - 1, binIdx + 1);
            const avgBin = (liveFreq[binIdx] + liveFreq[nextIdx]) / (2 * 255);
            const raw = avgBin * scale * weight * 1.15;
            targetVal = Math.min(1, Math.max(0.02, raw));
          } else {
            // Multi-harmonic cinema audio envelope: rich LFE pulse, vocal mids, crisp treble air
            const subBass =
              Math.exp(-Math.pow((norm - 0.1) / 0.14, 2)) *
              (0.62 + 0.34 * Math.sin(phase * 3.1 + 0.4) + 0.18 * Math.sin(phase * 6.4));
            const vocalMid =
              Math.exp(-Math.pow((norm - 0.44) / 0.22, 2)) *
              (0.48 + 0.28 * Math.sin(phase * 4.3 + i * 0.48) + 0.16 * Math.cos(phase * 7.2 - i * 0.3));
            const trebleAir =
              Math.exp(-Math.pow((norm - 0.8) / 0.2, 2)) *
              (0.32 + 0.26 * Math.sin(phase * 6.1 + i * 0.72) + 0.18 * Math.sin(phase * 11.3 + i * 1.1));
            const ripple = 0.08 + 0.06 * Math.sin(phase * 8.5 + i * 1.37);
            const raw = (subBass + vocalMid + trebleAir + ripple) * scale * weight;
            targetVal = staticSnapshot
              ? Math.min(0.94, Math.max(0.06, raw))
              : Math.min(1, Math.max(0.04, raw));
          }
        }

        // Fast attack, smooth phosphor decay
        const cur = bands[i];
        const attackRate = Math.min(1, dt * 16);
        const decayRate = Math.min(1, dt * 5.2);
        const nextVal = staticSnapshot
          ? targetVal
          : targetVal > cur
          ? cur + (targetVal - cur) * attackRate
          : cur + (targetVal - cur) * decayRate;
        bands[i] = nextVal;

        // Floating peak-hold cap physics honoring Decay / Latch / Off
        if (holdMode === 'off') {
          peaks[i] = nextVal;
          peakHold[i] = 0;
        } else if (staticSnapshot) {
          peaks[i] = Math.min(1, nextVal + 0.08);
          peakHold[i] = 0.25;
        } else if (nextVal >= peaks[i]) {
          peaks[i] = nextVal;
          peakHold[i] = 0.52;
        } else if (holdMode === 'latch') {
          peakHold[i] = 1;
        } else if (peakHold[i] > 0) {
          peakHold[i] -= dt;
        } else {
          peaks[i] = Math.max(nextVal, peaks[i] - dt * 0.42);
        }

        const weight = customBandWeight(norm, gains);
        const bandAlphaScale =
          focus === 'all' ? 1 : weight >= 0.9 ? 1.08 : Math.max(0.38, weight / 0.95);
        const litSegs = active
          ? Math.max(1, Math.round(nextVal * BAND_SEGMENTS))
          : 0;
        const peakSeg =
          active && holdMode !== 'off'
            ? Math.min(BAND_SEGMENTS - 1, Math.floor(peaks[i] * BAND_SEGMENTS))
            : -1;
        const x = i * (barW + gapX);

        for (let s = 0; s < BAND_SEGMENTS; s++) {
          const y = cssH - 2 - (s + 1) * segH - s * segGapY;
          const isLit = s < litSegs;
          const isPeak = s === peakSeg && peakSeg > 0 && active;
          const segRatio = s / (BAND_SEGMENTS - 1);

          if (isPeak) {
            ctx.fillStyle = `rgba(${peakRgb}, ${Math.min(1, 0.96 * bandAlphaScale)})`;
            ctx.shadowColor = `rgba(${mainRgb}, ${0.65 * bandAlphaScale})`;
            ctx.shadowBlur = 6;
          } else if (isLit) {
            const alpha = Math.min(1, (segRatio > 0.72 ? 0.9 : segRatio > 0.38 ? 0.68 : 0.44) * bandAlphaScale);
            ctx.fillStyle =
              segRatio > 0.72
                ? `rgba(${mainRgb}, ${alpha})`
                : `rgba(${midRgb}, ${alpha})`;
            ctx.shadowColor =
              segRatio > 0.72 ? `rgba(${mainRgb}, ${0.35 * bandAlphaScale})` : 'transparent';
            ctx.shadowBlur = segRatio > 0.72 ? 5 : 0;
          } else {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
            ctx.shadowColor = 'transparent';
            ctx.shadowBlur = 0;
          }

          ctx.fillRect(x, y, Math.max(1.5, barW), Math.max(1.5, segH));
        }
      }
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';

      let maxSpecPeak = 0;
      const source = holdMode === 'off' ? bands : peaks;
      for (let i = 0; i < BAND_COUNT; i++) {
        if (source[i] > maxSpecPeak) maxSpecPeak = source[i];
      }
      if (peakDbRef.current) {
        peakDbRef.current.textContent = active ? toPeakDb(maxSpecPeak) : 'PK -∞';
      }
      return;
    }

    // WAVEFORM MODE: Band-reactive oscilloscope with per-bucket peak-hold envelope & crest marker
    const midY = cssH / 2;
    const samples = Math.max(64, Math.min(180, Math.floor(cssW / 3)));
    const maxAmp = cssH * 0.45;
    const upperPeak = waveUpperPeakRef.current;
    const lowerPeak = waveLowerPeakRef.current;
    const waveTimers = wavePeakTimerRef.current;

    // Custom per-band synthesis weights driven directly by the Sub/Mid/High sliders
    const wSub = gains.sub;
    const wMid = gains.mid;
    const wHigh = gains.high;
    const totalBandWeight = wSub + wMid + wHigh;
    const breatheFreq =
      totalBandWeight > 0.01 ? (wSub * 1.2 + wMid * 2.1 + wHigh * 3.5) / totalBandWeight : 1.9;
    const subDominant = wSub > wMid * 1.25 && wSub > wHigh * 1.25;
    const highDominant = wHigh > wSub * 1.25 && wHigh > wMid * 1.25;

    const liveWaveAnalyser =
      audioSourceRef.current !== 'synth' &&
      analyserRef.current &&
      timeDataRef.current &&
      freqDataRef.current
        ? analyserRef.current
        : null;
    const liveTime = liveWaveAnalyser ? timeDataRef.current : null;
    const liveWaveFreq = liveWaveAnalyser ? freqDataRef.current : null;
    let liveEqBoost = 1;
    if (liveWaveAnalyser && liveTime && liveWaveFreq && active) {
      liveWaveAnalyser.getByteTimeDomainData(liveTime);
      liveWaveAnalyser.getByteFrequencyData(liveWaveFreq);
      const len = liveWaveFreq.length;
      const avg = (a: number, b: number) => {
        let sum = 0;
        const start = Math.max(0, Math.floor(a * len));
        const end = Math.max(start + 1, Math.min(len, Math.ceil(b * len)));
        for (let i = start; i < end; i++) sum += liveWaveFreq[i];
        return sum / ((end - start) * 255);
      };
      const subE = avg(0, 0.18);
      const midE = avg(0.18, 0.58);
      const highE = avg(0.58, 1.0);
      liveEqBoost =
        totalBandWeight > 0.001
          ? Math.max(0.12, Math.min(2.2, 0.55 + (subE * wSub + midE * wMid + highE * wHigh) * 1.9))
          : 0;
    }

    const evalPrimaryNorm = (u: number): number => {
      if (!active || totalBandWeight <= 0.001) return 0;
      if (liveTime) {
        const idx = Math.min(liveTime.length - 1, Math.floor(u * (liveTime.length - 1)));
        const sample = (liveTime[idx] - 128) / 128;
        return Math.max(-0.98, Math.min(0.98, sample * 1.65 * liveEqBoost * gainRef.current));
      }
      const env = Math.pow(Math.sin(u * Math.PI), 0.72);
      const subWave =
        wSub *
        Math.sin(u * Math.PI * 3.4 - phase * 2.5) *
        (0.75 + 0.25 * Math.sin(phase * 1.9));
      const midWave =
        wMid *
        Math.sin(u * Math.PI * 8.2 + phase * 4.4) *
        (0.7 + 0.3 * Math.cos(phase * 3.3 + u * 4.0));
      const highWave =
        wHigh *
        (Math.sin(u * Math.PI * 19.5 - phase * 8.6) * 0.65 +
          Math.cos(u * Math.PI * 29.0 + phase * 11.2) * 0.35);
      const breathe = 0.78 + 0.22 * Math.sin(phase * breatheFreq);
      const raw = (subWave + midWave + highWave) * 0.56 * env * breathe * scale;
      return Math.max(-0.98, Math.min(0.98, raw));
    };

    const evalSecondaryNorm = (u: number): number => {
      if (!active || totalBandWeight <= 0.001) return 0;
      if (liveTime) {
        const shifted = Math.max(0, Math.min(1, u - 0.04));
        const idx = Math.min(liveTime.length - 1, Math.floor(shifted * (liveTime.length - 1)));
        const sample = (liveTime[idx] - 128) / 128;
        return Math.max(-0.95, Math.min(0.95, sample * 0.95 * liveEqBoost * gainRef.current));
      }
      const env = Math.pow(Math.sin(u * Math.PI), 0.75);
      const s =
        wSub * 0.7 * Math.sin(u * Math.PI * 2.8 - phase * 1.9 + 0.7) +
        wMid * 0.65 * Math.sin(u * Math.PI * 6.4 + phase * 3.1 - 0.5) +
        wHigh * 0.5 * Math.cos(u * Math.PI * 15.0 - phase * 6.5 + 0.4);
      return Math.max(-0.95, Math.min(0.95, s * 0.46 * env * scale));
    };

    // Update per-bucket upper & lower peak-hold envelopes
    let frameMaxAbs = 0;
    let frameMaxBucket = Math.floor(WAVE_PEAK_BUCKETS / 2);
    let frameMaxSign: 1 | -1 = -1;
    for (let b = 0; b < WAVE_PEAK_BUCKETS; b++) {
      const u = b / (WAVE_PEAK_BUCKETS - 1);
      const v = evalPrimaryNorm(u);
      const absV = Math.abs(v);
      if (absV > frameMaxAbs) {
        frameMaxAbs = absV;
        frameMaxBucket = b;
        frameMaxSign = v <= 0 ? -1 : 1;
      }

      if (holdMode === 'off') {
        upperPeak[b] = 0;
        lowerPeak[b] = 0;
        waveTimers[b] = 0;
      } else if (staticSnapshot) {
        upperPeak[b] = active ? Math.min(0.98, Math.max(upperPeak[b], absV + 0.08)) : 0;
        lowerPeak[b] = active ? Math.max(-0.98, Math.min(lowerPeak[b], -absV - 0.08)) : 0;
        waveTimers[b] = 0.5;
      } else {
        if (v < lowerPeak[b]) {
          lowerPeak[b] = v;
          waveTimers[b] = 0.72;
        }
        if (v > upperPeak[b]) {
          upperPeak[b] = v;
          waveTimers[b] = 0.72;
        }
        if (holdMode === 'latch') {
          waveTimers[b] = 1;
        } else if (waveTimers[b] > 0) {
          waveTimers[b] = Math.max(0, waveTimers[b] - dt);
        } else {
          upperPeak[b] = Math.max(0, upperPeak[b] - dt * 0.44);
          lowerPeak[b] = Math.min(0, lowerPeak[b] + dt * 0.44);
        }
      }
    }

    // Track global held crest position & numeric peak readout
    if (holdMode === 'off') {
      globalPeakRef.current = frameMaxAbs;
      globalPeakBucketRef.current = frameMaxBucket;
      globalPeakSignRef.current = frameMaxSign;
      globalPeakTimerRef.current = 0;
    } else if (staticSnapshot) {
      if (!active) {
        globalPeakRef.current = 0;
      } else if (frameMaxAbs + 0.05 >= globalPeakRef.current || holdMode === 'decay') {
        globalPeakRef.current = Math.min(0.98, Math.max(frameMaxAbs + 0.05, holdMode === 'latch' ? globalPeakRef.current : 0));
        globalPeakBucketRef.current = frameMaxBucket;
        globalPeakSignRef.current = frameMaxSign;
      }
    } else if (frameMaxAbs >= globalPeakRef.current) {
      globalPeakRef.current = frameMaxAbs;
      globalPeakBucketRef.current = frameMaxBucket;
      globalPeakSignRef.current = frameMaxSign;
      globalPeakTimerRef.current = 0.9;
    } else if (holdMode === 'latch') {
      globalPeakTimerRef.current = 1;
    } else if (globalPeakTimerRef.current > 0) {
      globalPeakTimerRef.current = Math.max(0, globalPeakTimerRef.current - dt);
    } else {
      const decayed = globalPeakRef.current - dt * 0.34;
      if (decayed <= frameMaxAbs) {
        globalPeakRef.current = frameMaxAbs;
        globalPeakBucketRef.current = frameMaxBucket;
        globalPeakSignRef.current = frameMaxSign;
      } else {
        globalPeakRef.current = decayed;
      }
    }

    // Faint center zero-axis line
    ctx.strokeStyle = `rgba(${mainRgb}, 0.14)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(midY) + 0.5);
    ctx.lineTo(cssW, Math.round(midY) + 0.5);
    ctx.stroke();

    // Subtle horizontal peak-hold ceiling lines (upper & lower held crests)
    if (active && holdMode !== 'off' && globalPeakRef.current > 0.06) {
      const peakOffset = globalPeakRef.current * maxAmp;
      ctx.save();
      ctx.setLineDash(holdMode === 'latch' ? [2, 3] : [3, 4]);
      ctx.strokeStyle = `rgba(${peakRgb}, ${holdMode === 'latch' ? 0.36 : 0.24})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY - peakOffset);
      ctx.lineTo(cssW, midY - peakOffset);
      ctx.moveTo(0, midY + peakOffset);
      ctx.lineTo(cssW, midY + peakOffset);
      ctx.stroke();
      ctx.restore();
    }

    // Held peak envelope contour & phosphor bucket ticks
    if (active && holdMode !== 'off') {
      ctx.beginPath();
      let startedUpper = false;
      for (let b = 0; b < WAVE_PEAK_BUCKETS; b++) {
        if (upperPeak[b] <= 0.04) continue;
        const bx = (b / (WAVE_PEAK_BUCKETS - 1)) * cssW;
        const by = midY + upperPeak[b] * maxAmp;
        if (!startedUpper) {
          ctx.moveTo(bx, by);
          startedUpper = true;
        } else {
          ctx.lineTo(bx, by);
        }
      }
      ctx.strokeStyle = `rgba(${peakRgb}, ${holdMode === 'latch' ? 0.28 : 0.18})`;
      ctx.lineWidth = 0.85;
      ctx.stroke();

      ctx.beginPath();
      let startedLower = false;
      for (let b = 0; b < WAVE_PEAK_BUCKETS; b++) {
        if (lowerPeak[b] >= -0.04) continue;
        const bx = (b / (WAVE_PEAK_BUCKETS - 1)) * cssW;
        const by = midY + lowerPeak[b] * maxAmp;
        if (!startedLower) {
          ctx.moveTo(bx, by);
          startedLower = true;
        } else {
          ctx.lineTo(bx, by);
        }
      }
      ctx.stroke();

      ctx.fillStyle = `rgba(${peakRgb}, ${holdMode === 'latch' ? 0.78 : 0.58})`;
      for (let b = 0; b < WAVE_PEAK_BUCKETS; b++) {
        const bx = (b / (WAVE_PEAK_BUCKETS - 1)) * cssW;
        if (upperPeak[b] > 0.05) {
          ctx.fillRect(bx - 1, midY + upperPeak[b] * maxAmp - 0.75, 2, 1.5);
        }
        if (lowerPeak[b] < -0.05) {
          ctx.fillRect(bx - 1, midY + lowerPeak[b] * maxAmp - 0.75, 2, 1.5);
        }
      }
    }

    // Subtle fill envelope beneath primary trace when active
    if (active) {
      ctx.beginPath();
      ctx.moveTo(0, midY);
      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        ctx.lineTo(u * cssW, midY + evalPrimaryNorm(u) * maxAmp);
      }
      ctx.lineTo(cssW, midY);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, 0, 0, cssH);
      grad.addColorStop(0, `rgba(${mainRgb}, 0.16)`);
      grad.addColorStop(0.5, `rgba(${mainRgb}, 0.025)`);
      grad.addColorStop(1, `rgba(${mainRgb}, 0.16)`);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Secondary surround echo trace
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const y = midY + evalSecondaryNorm(u) * maxAmp;
      if (i === 0) ctx.moveTo(u * cssW, y);
      else ctx.lineTo(u * cssW, y);
    }
    ctx.strokeStyle = `rgba(${midRgb}, ${active ? 0.36 : 0.16})`;
    ctx.lineWidth = 1.1;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowBlur = 0;
    ctx.stroke();

    // Primary bright phosphor trace
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const y = midY + evalPrimaryNorm(u) * maxAmp;
      if (i === 0) ctx.moveTo(u * cssW, y);
      else ctx.lineTo(u * cssW, y);
    }
    ctx.strokeStyle = `rgba(${mainRgb}, ${active ? 0.96 : 0.28})`;
    ctx.lineWidth = active ? (subDominant ? 2.25 : highDominant ? 1.5 : 1.85) : 1.1;
    if (active) {
      ctx.shadowColor = `rgba(${mainRgb}, 0.58)`;
      ctx.shadowBlur = subDominant ? 13 : 10;
    }
    ctx.stroke();

    // Held global peak-hold crest marker (diamond + faint vertical tick)
    if (active && holdMode !== 'off' && globalPeakRef.current > 0.08) {
      const hx = (globalPeakBucketRef.current / (WAVE_PEAK_BUCKETS - 1)) * cssW;
      const hy = midY + globalPeakSignRef.current * globalPeakRef.current * maxAmp;
      ctx.save();
      ctx.strokeStyle = `rgba(${peakRgb}, ${holdMode === 'latch' ? 0.52 : 0.34})`;
      ctx.lineWidth = 1;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(hx, midY);
      ctx.lineTo(hx, hy);
      ctx.stroke();
      ctx.fillStyle = `rgba(${peakRgb}, 1)`;
      ctx.shadowColor = `rgba(${peakRgb}, 0.9)`;
      ctx.shadowBlur = holdMode === 'latch' ? 12 : 9;
      ctx.beginPath();
      ctx.moveTo(hx, hy - 3.6);
      ctx.lineTo(hx + 3.6, hy);
      ctx.lineTo(hx, hy + 3.6);
      ctx.lineTo(hx - 3.6, hy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // Live maximum crest dot when peak hold is disabled or sits above live crest
    if (active && frameMaxAbs > 0.08 && (holdMode === 'off' || frameMaxAbs < globalPeakRef.current - 0.05)) {
      const px = (frameMaxBucket / (WAVE_PEAK_BUCKETS - 1)) * cssW;
      const py = midY + frameMaxSign * frameMaxAbs * maxAmp;
      ctx.fillStyle = `rgba(${mainRgb}, 0.92)`;
      ctx.shadowColor = `rgba(${mainRgb}, 0.7)`;
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';

    if (peakDbRef.current) {
      peakDbRef.current.textContent = active ? toPeakDb(globalPeakRef.current) : 'PK -∞';
    }
  };

  const resetPeaks = () => {
    peaksRef.current.fill(0);
    peakHoldRef.current.fill(0);
    waveUpperPeakRef.current.fill(0);
    waveLowerPeakRef.current.fill(0);
    wavePeakTimerRef.current.fill(0);
    globalPeakRef.current = 0;
    globalPeakTimerRef.current = 0;
    globalPeakBucketRef.current = Math.floor(WAVE_PEAK_BUCKETS / 2);
    globalPeakSignRef.current = -1;
    if (peakDbRef.current) {
      peakDbRef.current.textContent = 'PK -∞';
    }
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!isSimulating || isStaticPerf || prefersReduced) {
      drawVisualizerFrame(isSimulating, 0.016, phaseRef.current || 1.25, true);
    }
  };

  const handleSelectBandPreset = (preset: Exclude<BandFocus, 'custom'>) => {
    setBandFocus(preset);
    setBandGains({ ...BAND_PRESETS[preset] });
  };

  const handleBandGainChange = (band: keyof BandGains, value: number) => {
    const clamped = Math.max(0, Math.min(1.5, Math.round(value * 20) / 20));
    setBandFocus('custom');
    setBandGains((prev) => ({ ...prev, [band]: clamped }));
  };

  // Re-draw static snapshot immediately whenever mode, band EQ, peak mode, or pipeline changes
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!isSimulating || isStaticPerf || prefersReduced) {
      drawVisualizerFrame(isSimulating, 0.016, phaseRef.current || 1.25, true);
    }
  }, [vizMode, bandFocus, bandGains, gainPreset, peakHoldMode, isSimulating, isStaticPerf, pipeline, audioSummary]);

  // Smooth 60/120fps continuous progress sweep + real-time audio visualizer via single rAF loop
  useEffect(() => {
    if (!isSimulating) {
      lastTsRef.current = null;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (barRef.current) barRef.current.style.transform = 'scaleX(0)';
      if (readoutRef.current) readoutRef.current.textContent = '0.0%';
      bandsRef.current.fill(0);
      peaksRef.current.fill(0);
      peakHoldRef.current.fill(0);
      waveUpperPeakRef.current.fill(0);
      waveLowerPeakRef.current.fill(0);
      wavePeakTimerRef.current.fill(0);
      globalPeakRef.current = 0;
      globalPeakTimerRef.current = 0;
      drawVisualizerFrame(false, 0.016, 0, true);
      return;
    }

    if (barRef.current) {
      barRef.current.style.transform = `scaleX(${(pctRef.current / 100).toFixed(4)})`;
    }
    if (readoutRef.current) {
      readoutRef.current.textContent = `${pctRef.current.toFixed(1)}%`;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (isStaticPerf || prefersReduced) {
      drawVisualizerFrame(true, 0.016, 1.25, true);
      return;
    }

    const step = (ts: number) => {
      if (typeof document !== 'undefined' && document.hidden) {
        lastTsRef.current = null;
        rafRef.current = null;
        return;
      }
      if (lastTsRef.current === null) {
        lastTsRef.current = ts;
      }
      const dt = Math.min(0.08, Math.max(0.001, (ts - lastTsRef.current) / 1000));
      lastTsRef.current = ts;

      const speedMult = pipeline.includes('FAST') ? 1.18 : pipeline === 'CPU' ? 0.85 : 1.0;
      phaseRef.current += dt * speedMult;

      const next = pctRef.current + dt * 2.8;
      pctRef.current = next >= 99.6 ? 10.0 : next;

      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${(pctRef.current / 100).toFixed(4)})`;
      }
      if (readoutRef.current) {
        readoutRef.current.textContent = `${pctRef.current.toFixed(1)}%`;
      }

      drawVisualizerFrame(true, dt, phaseRef.current, false);

      const nextTick = Math.floor(ts / 340) % 6;
      if (nextTick !== tickRef.current) {
        tickRef.current = nextTick;
        setTick(nextTick);
      }

      const nextLit = Math.max(1, Math.round((pctRef.current / 100) * LED_BLOCKS));
      if (nextLit !== litRef.current) {
        litRef.current = nextLit;
        setLitBlocks(nextLit);
      }

      rafRef.current = requestAnimationFrame(step);
    };

    const handleVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.hidden) {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
        lastTsRef.current = null;
      } else if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(step);
      }
    };

    const handleResize = () => {
      drawVisualizerFrame(true, 0.016, phaseRef.current, false);
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', handleResize);
    }
    if (typeof document === 'undefined' || !document.hidden) {
      rafRef.current = requestAnimationFrame(step);
    }
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', handleResize);
      }
      lastTsRef.current = null;
    };
  }, [isSimulating, isStaticPerf, pipeline]);

  const activeLitBlocks = isSimulating ? litBlocks : 0;
  const speedText = isSimulating
    ? pipeline.includes('FAST')
      ? '4.8x'
      : pipeline === 'CPU'
      ? '1.4x'
      : '3.2x'
    : '--';

  return (
    <section
      aria-label="HT-IV300 front-panel VFD display"
      className="sony-panel p-4 sm:p-5"
    >
      {/* Clean Hardware Display Strip */}
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 pb-3 border-b theme-border">
        <div className="flex flex-wrap items-center gap-2 text-[10px] tracking-[0.07em] uppercase theme-text-secondary min-w-0">
          <span className="inline-flex items-center gap-1.5 theme-text-primary whitespace-nowrap">
            <span
              className="w-1.5 h-1.5 rounded-full transition-all duration-300"
              style={{
                backgroundColor: isSimulating ? 'var(--accent-color)' : 'var(--app-text-muted)',
                boxShadow: isSimulating ? '0 0 8px rgba(var(--accent-rgb), 0.8)' : 'none',
              }}
              aria-hidden="true"
            />
            HT-IV300 DISPLAY
          </span>
          <span aria-hidden="true" className="theme-text-muted">·</span>
          <span className="font-mono tabular-nums theme-text-primary whitespace-nowrap">
            {targetResolution}
          </span>
          <span aria-hidden="true" className="theme-text-muted">·</span>
          <span className="truncate">{audioSummary}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            role="group"
            aria-label="Audio visualizer mode"
            className="inline-flex rounded-[6px] border border-white/12 bg-white/[0.03] p-0.5"
          >
            {(
              [
                { id: 'spectrum', label: 'Spectrum' },
                { id: 'waveform', label: 'Wave' },
              ] as const
            ).map((opt) => {
              const active = vizMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setVizMode(opt.id)}
                  className={`px-2 py-0.5 rounded-[4px] font-mono text-[9.5px] uppercase tracking-[0.08em] transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-[#040507] font-semibold'
                      : 'text-[#9AA3AE] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onToggleSim}
            className="sony-btn-secondary px-3 py-1 text-[10px] tracking-[0.1em] uppercase whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline focus-visible:outline-1"
          >
            {isSimulating ? 'Pause Display' : 'Animate Display'}
          </button>
        </div>
      </div>

      {/* Pure Black Crystal Glass Display Cavity */}
      <div
        data-testid="vfd-screen"
        className="sony-vfd-window relative overflow-hidden mt-3.5 px-4 py-4 sm:px-6 sm:py-5"
      >
        {/* Subtle Crystalline Facets & Flowing Silk Wave Inside Black Glass */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 120"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-40"
        >
          <polygon points="0,0 240,0 110,120 0,80" fill="rgba(255,255,255,0.03)" />
          <polygon points="560,0 800,0 800,90 670,120" fill="rgba(255,255,255,0.035)" />
          <g className={presetSpec.animateBackground ? 'xmb-ribbon-flow' : undefined}>
            <path
              d="M-40,74 C210,36 420,104 840,52 L840,66 C420,118 210,50 -40,88 Z"
              fill="rgba(255,255,255,0.06)"
            />
            <path
              d="M-40,80 C240,48 480,108 840,64"
              fill="none"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1"
            />
          </g>
        </svg>

        {/* Startup Silver-White Power-On Sweep */}
        <div
          aria-hidden="true"
          className="sony-power-sweep pointer-events-none absolute inset-y-0 left-0 w-24 bg-gradient-to-r from-transparent via-white/20 to-transparent"
        />

        <div className="relative z-10 grid grid-cols-1 md:grid-cols-12 items-center gap-4">
          {/* Two-Line Status Readout + 6 Surround Channel Lamps */}
          <div className="md:col-span-8 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 border-b border-white/10 pb-2.5">
              <div>
                <div className="text-[10px] tracking-[0.12em] uppercase text-[#9AA3AE]">
                  USB 5.1CH PLAYBACK
                </div>
                <div
                  className={`mt-1 font-mono text-base sm:text-lg tracking-[0.08em] uppercase transition-colors duration-300 ${
                    isSimulating
                      ? pipeline === 'CPU'
                        ? 'text-[#FFB000]'
                        : 'text-[#FFFFFF] drop-shadow-[0_0_8px_rgba(255,255,255,0.35)]'
                      : 'text-[#9AA3AE]'
                  }`}
                >
                  {isSimulating ? pipeline : 'STANDBY'}
                </div>
              </div>
              <div className="font-mono text-xs tracking-[0.08em] uppercase text-[#9AA3AE] tabular-nums">
                {isSimulating
                  ? queueStatusLabel || 'FILE 2 OF 5 · H.264 HIGH'
                  : 'READY FOR QUEUE'}
              </div>
            </div>

            {/* Row of 6 Channel Lamps with smooth phosphor decay */}
            <div className="flex flex-wrap items-center gap-2">
              {CHANNELS.map((ch, idx) => {
                const lit = isSimulating
                  ? idx === tick ||
                    idx === (tick + 1) % 6 ||
                    ((ch === 'L' || ch === 'C' || ch === 'R') && tick % 2 === 0)
                  : false;
                return (
                  <span
                    key={ch}
                    className={`inline-flex items-center justify-center w-10 h-6 rounded-[1px] font-mono text-[11px] tracking-[0.06em] border transition-[background-color,border-color,color,box-shadow] duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                      lit
                        ? 'bg-[#161B24] border-[#FFFFFF] text-[#FFFFFF] shadow-[0_0_12px_rgba(255,255,255,0.34)]'
                        : 'bg-[#07080B] border-[#181C24] text-[#4A525C]'
                    }`}
                  >
                    {ch}
                  </span>
                );
              })}
            </div>
          </div>

          {/* Right: Large Tabular VFD Digits + Speed */}
          <div className="md:col-span-4 md:text-right flex md:flex-col items-baseline md:items-end justify-between gap-2">
            <div
              className={`px-3 py-1.5 rounded-[1px] border transition-[background-color,border-color,box-shadow] duration-[360ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                isSimulating
                  ? 'bg-[#101319] border-[#7E8898] shadow-[0_0_16px_rgba(255,255,255,0.14)]'
                  : 'bg-[#040507] border-[#181C24]'
              }`}
            >
              <div
                ref={readoutRef}
                data-testid="desktop-vfd-readout"
                className={`font-mono text-3xl sm:text-4xl font-light tracking-wider tabular-nums leading-none transition-colors duration-[320ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                  isSimulating ? 'text-[#FFFFFF]' : 'text-[#9AA3AE]'
                }`}
              />
            </div>
            <div className="font-mono text-xs tracking-[0.1em] uppercase tabular-nums text-[#E8EEF5]">
              {isSimulating ? `SPD ${speedText}` : 'SPD --'}
            </div>
          </div>
        </div>

        {/* Real-Time Phosphor Audio Spectrum / Waveform Visualizer */}
        <div className="relative z-10 mt-4 pt-3 border-t border-white/10">
          <input
            ref={audioFileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.flac,.m4a,.ogg,.aac"
            onChange={handleAudioFileChange}
            className="sr-only"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[9px] font-mono tracking-[0.1em] uppercase text-[#7E8898] mb-2">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                {audioSource === 'mic'
                  ? 'LIVE MIC · '
                  : audioSource === 'file'
                  ? 'AUDIO FILE · '
                  : ''}
                {vizMode === 'spectrum'
                  ? bandFocus === 'custom'
                    ? 'AUDIO SPECTRUM · CUSTOM EQ'
                    : `AUDIO SPECTRUM · ${BAND_OPTIONS.find((b) => b.id === bandFocus)?.range ?? 'FULL'}`
                  : bandFocus === 'custom'
                  ? 'WAVEFORM · CUSTOM EQ REACTIVE'
                  : `WAVEFORM · ${BAND_OPTIONS.find((b) => b.id === bandFocus)?.range ?? 'FULL'} REACTIVE`}
              </span>

              {/* Audio Input Source Switcher */}
              <div
                role="group"
                aria-label="Visualizer audio input source"
                className="inline-flex rounded-[5px] border border-white/12 bg-black/50 p-0.5"
              >
                {(
                  [
                    { id: 'synth', label: 'Synth' },
                    { id: 'mic', label: 'Mic' },
                    { id: 'file', label: 'File' },
                  ] as const
                ).map((opt) => {
                  const active = audioSource === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => void handleSelectAudioSource(opt.id)}
                      className={`px-1.5 py-0.5 rounded-[3px] font-mono text-[8.5px] uppercase tracking-[0.06em] transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#040507] font-semibold'
                          : 'text-[#8C96A4] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {audioSource === 'file' && audioFileName && (
                <button
                  type="button"
                  onClick={handleToggleFilePlay}
                  className="px-1.5 py-0.5 rounded-[4px] border border-white/20 bg-white/[0.06] text-[#E8EEF5] hover:border-white/40 font-mono text-[8.5px] normal-case tracking-normal cursor-pointer max-w-[140px] truncate"
                  title={audioFileName}
                >
                  {audioFilePlaying ? '❚❚ ' : '▶ '}
                  {audioFileName}
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* Frequency Band Reactivity Presets */}
              <div
                role="group"
                aria-label="Frequency band reactivity presets"
                className="inline-flex rounded-[5px] border border-white/12 bg-black/50 p-0.5"
              >
                {BAND_OPTIONS.map((opt) => {
                  const active = bandFocus === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectBandPreset(opt.id)}
                      className={`px-1.5 py-0.5 rounded-[3px] font-mono text-[8.5px] uppercase tracking-[0.06em] transition-colors cursor-pointer ${
                        active
                          ? 'bg-white text-[#040507] font-semibold'
                          : 'text-[#8C96A4] hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {/* Sensitivity Gain Toggle */}
              <button
                type="button"
                aria-label={`Visualizer gain ${gainPreset}x — click to cycle`}
                onClick={() =>
                  setGainPreset((cur) => {
                    const idx = GAIN_STEPS.indexOf(cur);
                    return GAIN_STEPS[(idx + 1) % GAIN_STEPS.length];
                  })
                }
                className="px-1.5 py-0.5 rounded-[4px] border border-white/12 bg-white/[0.04] text-[#D4DCE6] hover:border-white/30 font-mono text-[8.5px] tabular-nums cursor-pointer"
                title="Cycle visualizer reactivity gain"
              >
                {gainPreset === 1 ? '1.0×' : `${gainPreset}×`}
              </button>

              {/* Peak Hold Mode Cycle */}
              <button
                type="button"
                aria-label={`${PEAK_HOLD_LABELS[peakHoldMode]} — click to cycle`}
                onClick={() =>
                  setPeakHoldMode((cur) => {
                    const idx = PEAK_HOLD_STEPS.indexOf(cur);
                    return PEAK_HOLD_STEPS[(idx + 1) % PEAK_HOLD_STEPS.length];
                  })
                }
                className={`px-1.5 py-0.5 rounded-[4px] border font-mono text-[8.5px] uppercase tracking-[0.05em] transition-colors cursor-pointer ${
                  peakHoldMode === 'latch'
                    ? 'border-white/60 bg-white text-[#040507] font-semibold'
                    : peakHoldMode === 'decay'
                    ? 'border-white/20 bg-white/[0.06] text-[#E8EEF5] hover:border-white/40'
                    : 'border-white/10 bg-transparent text-[#6E7785] hover:text-[#BFC8D4]'
                }`}
                title="Cycle peak hold mode (Decay / Latch / Off)"
              >
                {PEAK_HOLD_LABELS[peakHoldMode]}
              </button>

              {/* Reset Held Peaks */}
              <button
                type="button"
                onClick={resetPeaks}
                disabled={peakHoldMode === 'off'}
                aria-label="Reset held peaks"
                title="Clear held peak indicators"
                className="px-1.5 py-0.5 rounded-[4px] border border-white/12 bg-white/[0.03] text-[#9AA3AE] hover:text-white hover:border-white/30 disabled:opacity-40 disabled:cursor-not-allowed font-mono text-[8.5px] uppercase tracking-[0.05em] cursor-pointer"
              >
                Reset
              </button>

              <span
                ref={peakDbRef}
                data-testid="vfd-peak-hold"
                className="tabular-nums text-[#E8EEF5] min-w-[60px] text-right"
              >
                {isSimulating ? 'PK -1.8 dB' : 'PK -∞'}
              </span>
              <span aria-hidden="true" className="text-white/25">·</span>
              <span className="tabular-nums text-[#9AA3AE]">
                {isSimulating ? '48 KHZ' : 'IDLE'}
              </span>
            </div>
          </div>

          {audioError && (
            <div
              role="status"
              className="mb-2 rounded-[4px] border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 font-mono text-[9px] text-amber-200"
            >
              {audioError}
            </div>
          )}

          <div className="rounded-[2px] border border-white/10 bg-[#040507]/80 px-2 py-1.5">
            <canvas
              ref={canvasRef}
              aria-label={
                vizMode === 'spectrum'
                  ? 'Real-time 32-band audio frequency spectrum visualizer with custom band reactivity'
                  : 'Real-time frequency-reactive audio waveform visualizer with peak hold'
              }
              className="block w-full h-[58px] sm:h-[68px]"
            />
          </div>

          {vizMode === 'spectrum' && (
            <div
              aria-hidden="true"
              className="mt-1 flex items-center justify-between px-1 font-mono text-[8.5px] tracking-[0.06em] text-[#5F6875] tabular-nums"
            >
              {FREQ_LABELS.map((hz) => (
                <span key={hz}>{hz}</span>
              ))}
              <span>HZ</span>
            </div>
          )}

          {/* Custom Per-Band Reactivity Strip */}
          <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2.5 rounded-[4px] border border-white/10 bg-black/45 px-2.5 py-2">
            {BAND_SLIDERS.map(({ key, label, freq, ariaLabel }) => {
              const val = bandGains[key];
              const pct = Math.round((val / 1.5) * 100);
              return (
                <label key={key} className="block space-y-1">
                  <div className="flex items-center justify-between font-mono text-[8.5px] uppercase tracking-[0.06em]">
                    <span className="text-[#D4DCE6]">
                      {label}{' '}
                      <span className="text-[#6E7785]">{freq}</span>
                    </span>
                    <span
                      className={`tabular-nums ${
                        isCpu && val > 0 ? 'text-[#FFB000]' : 'text-[#E8EEF5]'
                      }`}
                    >
                      {pct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={val}
                    aria-label={ariaLabel}
                    onChange={(e) => handleBandGainChange(key, parseFloat(e.target.value))}
                    className="sony-slider w-full bg-white/15"
                  />
                </label>
              );
            })}
          </div>
        </div>

        {/* Continuous Flowing Light Meter + Segmented LED Groove */}
        <div className="relative z-10 mt-3.5 pt-3 border-t border-white/10 space-y-1.5">
          {/* Continuous silk progress filament */}
          <div className="relative h-[2px] w-full bg-[#101319] overflow-hidden">
            <div
              ref={barRef}
              className="h-full w-full origin-left will-change-transform bg-gradient-to-r from-[#6C7789] via-[#E8EEF5] to-[#FFFFFF] shadow-[0_0_8px_#FFFFFF]"
            />
          </div>

          {/* Monochrome Silver Segmented LED-Block Progress Strip */}
          <div
            aria-hidden="true"
            className="grid gap-[2px]"
            style={{ gridTemplateColumns: `repeat(${LED_BLOCKS}, minmax(0, 1fr))` }}
          >
            {LED_INDICES.map((idx) => {
              const on = idx < activeLitBlocks;
              const head = idx === activeLitBlocks - 1 && isSimulating;
              return (
                <span
                  key={idx}
                  className={`h-[4px] rounded-[1px] transition-[background-color,box-shadow] duration-[280ms] ease-[cubic-bezier(0.16,1,0.3,1)] ${
                    head
                      ? 'bg-[#FFFFFF] shadow-[0_0_8px_#FFFFFF]'
                      : on
                      ? 'bg-[#BFC8D4] shadow-[0_0_4px_rgba(255,255,255,0.3)]'
                      : 'bg-[#101319]'
                  }`}
                />
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
