import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useThemePerf } from '../context/ThemePerfContext';
import type { WorkbenchConfig } from '../utils/iv300Logic';
import { playPs5Sound } from '../utils/ps5Audio';

export type SurroundChannelId = 'L' | 'R' | 'C' | 'LFE' | 'Ls' | 'Rs';
type TestScene = 'cinema' | 'dialogue' | 'music' | 'sweep';

interface ChannelSpec {
  id: SurroundChannelId;
  name: string;
  role: string;
  // Relative speaker ring position in 120x104 SVG viewBox
  cx: number;
  cy: number;
}

const CHANNELS: readonly ChannelSpec[] = [
  { id: 'L', name: 'L', role: 'Front Left', cx: 22, cy: 26 },
  { id: 'R', name: 'R', role: 'Front Right', cx: 98, cy: 26 },
  { id: 'C', name: 'C', role: 'Center', cx: 60, cy: 16 },
  { id: 'LFE', name: 'LFE', role: 'Subwoofer', cx: 60, cy: 52 },
  { id: 'Ls', name: 'Ls', role: 'Surr Left', cx: 18, cy: 78 },
  { id: 'Rs', name: 'Rs', role: 'Surr Right', cx: 102, cy: 78 },
] as const;

const SWEEP_ORDER: readonly SurroundChannelId[] = ['L', 'C', 'R', 'Rs', 'Ls', 'LFE'];
const CHANNEL_TONES: Record<
  SurroundChannelId,
  { freq: number; pan: number; gain: number; lowpass?: number }
> = {
  L: { freq: 440, pan: -0.88, gain: 0.14 },
  C: { freq: 523.25, pan: 0, gain: 0.13 },
  R: { freq: 440, pan: 0.88, gain: 0.14 },
  Rs: { freq: 329.63, pan: 1.0, gain: 0.12, lowpass: 1400 },
  Ls: { freq: 329.63, pan: -1.0, gain: 0.12, lowpass: 1400 },
  LFE: { freq: 65, pan: 0, gain: 0.24, lowpass: 115 },
};
const SEGMENTS = 18;
const DB_TICKS = ['0', '-6', '-12', '-24', '-48'] as const;

const SCENE_OPTIONS: readonly { id: TestScene; label: string }[] = [
  { id: 'cinema', label: 'Cinema' },
  { id: 'dialogue', label: 'Dialogue' },
  { id: 'music', label: 'Music' },
  { id: 'sweep', label: 'Ch. Sweep' },
];

function linearToDbLabel(level: number): string {
  if (level <= 0.01) return '-∞';
  const db = 20 * Math.log10(Math.min(1, level));
  if (db <= -48) return '-∞';
  return `${db.toFixed(1)}`;
}

function dbToNormalized(db: number): number {
  return Math.max(0, Math.min(1, (db + 48) / 48));
}

function computeChannelTarget(
  ch: SurroundChannelId,
  t: number,
  scene: TestScene,
  effectiveUpmix: 'Off' | 'Cinema 5.1' | 'Ambient Wide',
  config: WorkbenchConfig,
  bypassDsp: boolean
): number {
  // Base stereo L/R source waveform per test scene
  const lWave =
    scene === 'dialogue'
      ? 0.24 + 0.2 * Math.abs(Math.sin(t * 2.9 + 0.2)) * (0.55 + 0.45 * Math.sin(t * 7.1))
      : scene === 'music'
      ? 0.48 + 0.34 * Math.abs(Math.sin(t * 4.4)) * (0.65 + 0.35 * Math.cos(t * 2.1))
      : 0.42 + 0.4 * Math.abs(Math.sin(t * 3.1 + 0.4)) * (0.6 + 0.4 * Math.sin(t * 6.3));

  const rWave =
    scene === 'dialogue'
      ? 0.22 + 0.2 * Math.abs(Math.sin(t * 2.9 + 0.5)) * (0.55 + 0.45 * Math.sin(t * 6.7))
      : scene === 'music'
      ? 0.46 + 0.36 * Math.abs(Math.sin(t * 4.4 + 0.6)) * (0.62 + 0.38 * Math.sin(t * 2.4))
      : 0.4 + 0.42 * Math.abs(Math.sin(t * 3.1 + 0.95)) * (0.58 + 0.42 * Math.cos(t * 5.9));

  // Center vocal cadence
  const centerVoice =
    scene === 'dialogue'
      ? 0.52 + 0.38 * Math.abs(Math.sin(t * 4.1)) * (0.4 + 0.6 * Math.abs(Math.sin(t * 10.2)))
      : scene === 'music'
      ? 0.3 + 0.26 * Math.abs(Math.sin(t * 3.7 + 0.3))
      : 0.38 + 0.34 * Math.abs(Math.sin(t * 2.6 + 0.1)) * (0.5 + 0.5 * Math.sin(t * 8.4));

  // Low-frequency rumble/kick pulse
  const subPulse =
    scene === 'dialogue'
      ? 0.12 + 0.14 * Math.pow(Math.abs(Math.sin(t * 1.4)), 3)
      : scene === 'music'
      ? 0.32 + 0.56 * Math.pow(Math.abs(Math.sin(t * 2.2)), 4)
      : 0.22 + 0.66 * Math.pow(Math.abs(Math.sin(t * 1.35 + 0.2)), 3.2);

  // Ambient / surround reflections
  const surrL =
    scene === 'dialogue'
      ? 0.08 + 0.1 * Math.abs(Math.sin(t * 1.9 + 1.1))
      : scene === 'music'
      ? 0.28 + 0.32 * Math.abs(Math.sin(t * 2.7 + 1.4))
      : 0.24 + 0.46 * Math.abs(Math.sin(t * 2.1 + 1.8));

  const surrR =
    scene === 'dialogue'
      ? 0.08 + 0.1 * Math.abs(Math.sin(t * 1.9 + 2.0))
      : scene === 'music'
      ? 0.27 + 0.33 * Math.abs(Math.sin(t * 2.7 + 2.5))
      : 0.24 + 0.46 * Math.abs(Math.sin(t * 2.1 + 2.9));

  // Channel sweep test isolates one discrete speaker at a time
  if (scene === 'sweep') {
    const step = Math.floor(t * 1.15) % SWEEP_ORDER.length;
    const active = SWEEP_ORDER[step];
    const phaseInStep = (t * 1.15) % 1;
    const env = Math.sin(phaseInStep * Math.PI);
    return ch === active ? Math.max(0.06, 0.88 * env) : 0.015;
  }

  let raw = 0;

  if (bypassDsp) {
    // Stereo passthrough (Keep original with no DSP active)
    raw = ch === 'L' ? lWave : ch === 'R' ? rWave : 0.01;
  } else if (effectiveUpmix === 'Cinema 5.1') {
    // Exact coefficients matching iv300Logic.ts pan=5.1(side) matrix
    if (ch === 'L') raw = 0.9 * lWave;
    else if (ch === 'R') raw = 0.9 * rWave;
    else if (ch === 'C') raw = 0.5 * lWave + 0.5 * rWave;
    else if (ch === 'LFE') raw = (0.35 * lWave + 0.35 * rWave) * (0.65 + 0.65 * subPulse);
    else if (ch === 'Ls') raw = Math.abs(0.55 * lWave - 0.4 * rWave) + 0.28 * surrL;
    else raw = Math.abs(0.55 * rWave - 0.4 * lWave) + 0.28 * surrR;
  } else if (effectiveUpmix === 'Ambient Wide') {
    // Wider surround dispersion + dedicated 120–220 Hz LFE crossover
    if (ch === 'L') raw = 0.86 * lWave;
    else if (ch === 'R') raw = 0.86 * rWave;
    else if (ch === 'C') raw = 0.42 * centerVoice + 0.24 * (lWave + rWave) * 0.5;
    else if (ch === 'LFE') raw = 0.84 * subPulse;
    else if (ch === 'Ls') raw = 0.42 * lWave + 0.54 * surrL;
    else raw = 0.42 * rWave + 0.54 * surrR;
  } else {
    // Discrete 5.1 encode (no stereo upmix matrix)
    if (ch === 'L') raw = lWave;
    else if (ch === 'R') raw = rWave;
    else if (ch === 'C') raw = centerVoice;
    else if (ch === 'LFE') raw = subPulse * 0.9;
    else if (ch === 'Ls') raw = surrL * 0.85;
    else raw = surrR * 0.85;
  }

  // Apply live DSP modifiers from config
  if (!bypassDsp) {
    if (ch === 'C' && config.dialogueBoost !== 'Off') {
      const gain = config.dialogueBoost === '+6 dB' ? 1.48 : 1.24;
      raw *= gain;
    }
    if (ch === 'LFE' && config.bassBoost) {
      raw *= 1.36; // +3.5 dB @ 90 Hz
    }
    if (config.nightMode) {
      // Dynamic range compression: lifts quiet signals, tames loud peaks
      raw = Math.pow(Math.max(0.001, raw), 0.72) * 0.86;
    }
    // alimiter=limit=0.95 safety ceiling
    raw = Math.min(0.95, raw);
  }

  return Math.max(0.008, Math.min(1, raw));
}

export function SurroundMeterPanel({
  config,
  isSimulating,
  onToggleSim,
}: {
  config: WorkbenchConfig;
  isSimulating: boolean;
  onToggleSim: () => void;
}) {
  const { presetSpec } = useThemePerf();
  const isStaticPerf = presetSpec.bgFrameCapFps === 0;

  const [scene, setScene] = useState<TestScene>('cinema');
  const [tonesEnabled, setTonesEnabled] = useState(true);
  const [muted, setMuted] = useState<Record<SurroundChannelId, boolean>>({
    L: false,
    R: false,
    C: false,
    LFE: false,
    Ls: false,
    Rs: false,
  });
  const [solo, setSolo] = useState<SurroundChannelId | null>(null);
  const [levels, setLevels] = useState<Record<SurroundChannelId, number>>({
    L: 0.62,
    R: 0.58,
    C: 0.71,
    LFE: 0.44,
    Ls: 0.36,
    Rs: 0.34,
  });
  const [peaks, setPeaks] = useState<Record<SurroundChannelId, number>>({
    L: 0.74,
    R: 0.71,
    C: 0.82,
    LFE: 0.62,
    Ls: 0.49,
    Rs: 0.47,
  });

  const levelRef = useRef<Record<SurroundChannelId, number>>({ ...levels });
  const peakRef = useRef<Record<SurroundChannelId, number>>({ ...peaks });
  const holdRef = useRef<Record<SurroundChannelId, number>>({
    L: 0,
    R: 0,
    C: 0,
    LFE: 0,
    Ls: 0,
    Rs: 0,
  });
  const phaseRef = useRef(0);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const lastSweepStepRef = useRef<number>(-1);
  const tonesEnabledRef = useRef(tonesEnabled);
  tonesEnabledRef.current = tonesEnabled;

  const ensureToneContext = (): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  };

  const triggerChannelTone = (ch: SurroundChannelId) => {
    const ctx = ensureToneContext();
    if (!ctx || ctx.state !== 'running') return;
    const spec = CHANNEL_TONES[ch];
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(spec.freq, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(spec.gain, now + 0.055);
    env.gain.setValueAtTime(spec.gain, now + 0.42);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    let tail: AudioNode = osc;
    if (spec.lowpass) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(spec.lowpass, now);
      tail.connect(filter);
      tail = filter;
    }

    tail.connect(env);
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(spec.pan, now);
      env.connect(panner);
      panner.connect(ctx.destination);
    } else {
      env.connect(ctx.destination);
    }

    osc.start(now);
    osc.stop(now + 0.75);
  };

  const [abMode, setAbMode] = useState<'raw' | 'dsp'>('dsp');

  const playDspAudition = (mode: 'raw' | 'dsp') => {
    const ctx = ensureToneContext();
    if (!ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;

    // Synthesize a brief cinema triad: sub (80Hz) + dialogue fundamental (420Hz) + presence (1.8kHz)
    const freqs = [
      { f: 80, g: 0.09 },
      { f: 420, g: 0.055 },
      { f: 1800, g: 0.04 },
    ];
    const mix = ctx.createGain();
    mix.gain.setValueAtTime(0.0001, now);
    mix.gain.exponentialRampToValueAtTime(0.65, now + 0.04);
    mix.gain.setValueAtTime(0.55, now + 0.28);
    mix.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);

    let chain: AudioNode = mix;
    if (mode === 'dsp') {
      if (config.bassBoost) {
        const bass = ctx.createBiquadFilter();
        bass.type = 'lowshelf';
        bass.frequency.setValueAtTime(85, now);
        bass.gain.setValueAtTime(4.5, now);
        chain.connect(bass);
        chain = bass;
      }
      if (config.dialogueBoost !== 'Off') {
        const dlg = ctx.createBiquadFilter();
        dlg.type = 'peaking';
        dlg.frequency.setValueAtTime(1800, now);
        dlg.Q.setValueAtTime(1.2, now);
        dlg.gain.setValueAtTime(config.dialogueBoost === '+6 dB' ? 6 : 3, now);
        chain.connect(dlg);
        chain = dlg;
      }
      if (config.nightMode) {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-24, now);
        comp.ratio.setValueAtTime(6, now);
        comp.attack.setValueAtTime(0.008, now);
        comp.release.setValueAtTime(0.18, now);
        chain.connect(comp);
        chain = comp;
      }
    }
    chain.connect(ctx.destination);

    for (const item of freqs) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = item.f < 120 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(item.f, now);
      g.gain.setValueAtTime(item.g, now);
      osc.connect(g);
      g.connect(mix);
      osc.start(now);
      osc.stop(now + 0.65);
    }
  };

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const effectiveUpmix: WorkbenchConfig['upmixMode'] =
    config.upmixMode !== 'Off'
      ? config.upmixMode
      : config.upmixStereo
      ? 'Cinema 5.1'
      : 'Off';

  const hasAudioDsp =
    effectiveUpmix !== 'Off' ||
    config.dialogueBoost !== 'Off' ||
    config.nightMode ||
    config.bassBoost ||
    config.audioDelayMs !== 0;

  const bypassDsp = config.audioMode === 'Keep original' && !hasAudioDsp;

  const layoutLabel =
    bypassDsp
      ? '2.0 Copy'
      : config.audioFormat === 'DTS'
      ? '5.1(side)'
      : '5.1';

  const bitrateLabel = useMemo(() => {
    if (bypassDsp) return 'Original';
    if (config.audioFormat === 'Dolby Digital') {
      return config.audioBitrate === 'Maximum' ? '640 kbps' : '448 kbps';
    }
    if (config.audioFormat === 'Dolby Digital Plus') {
      return config.audioBitrate === 'Maximum' ? '1024 kbps' : '640 kbps';
    }
    return config.audioBitrate === 'Maximum' ? '1536 kbps' : '768 kbps';
  }, [bypassDsp, config.audioFormat, config.audioBitrate]);

  const anyMuteOrSolo = solo !== null || Object.values(muted).some(Boolean);

  const isChannelAudible = (ch: SurroundChannelId) => {
    if (solo !== null) return ch === solo;
    return !muted[ch];
  };

  // Store latest inputs in refs so animation loop doesn't restart on every prop tweak
  const simRef = useRef({
    scene,
    effectiveUpmix,
    config,
    bypassDsp,
    muted,
    solo,
  });
  simRef.current = { scene, effectiveUpmix, config, bypassDsp, muted, solo };

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

    const stepSnapshot = (t: number) => {
      const s = simRef.current;
      const nextLv: Record<SurroundChannelId, number> = { ...levelRef.current };
      const nextPk: Record<SurroundChannelId, number> = { ...peakRef.current };
      for (const ch of CHANNELS) {
        const audible = s.solo !== null ? ch.id === s.solo : !s.muted[ch.id];
        const v = audible
          ? computeChannelTarget(ch.id, t, s.scene, s.effectiveUpmix, s.config, s.bypassDsp)
          : 0.008;
        nextLv[ch.id] = v;
        nextPk[ch.id] = Math.max(v, nextLv[ch.id]);
      }
      levelRef.current = nextLv;
      peakRef.current = nextPk;
      setLevels(nextLv);
      setPeaks(nextPk);
    };

    if (!isSimulating || isStaticPerf || prefersReduced) {
      stepSnapshot(phaseRef.current + 1.25);
      return;
    }

    let rafId = 0;
    let lastTs = performance.now();
    let emitAccum = 0;

    const tick = (now: number) => {
      if (document.visibilityState === 'visible') {
        const dt = Math.min(0.08, Math.max(0.001, (now - lastTs) / 1000));
        phaseRef.current += dt;
        emitAccum += dt;

        const s = simRef.current;
        const lv = levelRef.current;
        const pk = peakRef.current;
        const hold = holdRef.current;

        if (s.scene === 'sweep') {
          const step = Math.floor(phaseRef.current * 1.15) % SWEEP_ORDER.length;
          if (step !== lastSweepStepRef.current) {
            lastSweepStepRef.current = step;
            const activeCh = SWEEP_ORDER[step];
            const chAudible = s.solo !== null ? activeCh === s.solo : !s.muted[activeCh];
            if (tonesEnabledRef.current && chAudible) {
              triggerChannelTone(activeCh);
            }
          }
        } else {
          lastSweepStepRef.current = -1;
        }

        for (const ch of CHANNELS) {
          const audible = s.solo !== null ? ch.id === s.solo : !s.muted[ch.id];
          const target = audible
            ? computeChannelTarget(ch.id, phaseRef.current, s.scene, s.effectiveUpmix, s.config, s.bypassDsp)
            : 0;

          const cur = lv[ch.id];
          // Fast ballistic attack, smooth decay
          const alpha = target > cur ? Math.min(1, dt * 18) : Math.min(1, dt * 5.8);
          const next = cur + (target - cur) * alpha;
          lv[ch.id] = next;

          if (next >= pk[ch.id]) {
            pk[ch.id] = next;
            hold[ch.id] = 0.65; // hold peak cap 650ms
          } else if (hold[ch.id] > 0) {
            hold[ch.id] = Math.max(0, hold[ch.id] - dt);
          } else {
            pk[ch.id] = Math.max(next, pk[ch.id] - dt * 0.42);
          }
        }

        // Throttle React renders to ~24 Hz for silky crisp LEDs with minimal CPU overhead
        if (emitAccum >= 0.042) {
          emitAccum = 0;
          setLevels({ ...lv });
          setPeaks({ ...pk });
        }
      }
      lastTs = now;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isSimulating, isStaticPerf, scene, effectiveUpmix, bypassDsp, solo, muted, config]);

  const toggleMute = (ch: SurroundChannelId) => {
    void playPs5Sound('select');
    if (solo === ch) {
      setSolo(null);
      return;
    }
    setMuted((prev) => ({ ...prev, [ch]: !prev[ch] }));
  };

  const toggleSolo = (ch: SurroundChannelId) => {
    void playPs5Sound('nav');
    setSolo((prev) => (prev === ch ? null : ch));
  };

  const resetMixer = () => {
    void playPs5Sound('back');
    setSolo(null);
    setMuted({ L: false, R: false, C: false, LFE: false, Ls: false, Rs: false });
  };

  const activeDspBadges = useMemo(() => {
    const out: string[] = [];
    if (bypassDsp) return ['Passthrough · No DSP'];
    if (effectiveUpmix === 'Cinema 5.1') out.push('pan=5.1 matrix');
    else if (effectiveUpmix === 'Ambient Wide') out.push('surround 120–220 Hz');
    if (config.dialogueBoost !== 'Off') out.push(`C ${config.dialogueBoost}`);
    if (config.bassBoost) out.push('LFE +3.5 dB');
    if (config.nightMode) out.push('Night DRC');
    if (hasAudioDsp) out.push('Limiter -0.4 dB');
    if (out.length === 0) out.push('Discrete 5.1');
    return out;
  }, [bypassDsp, effectiveUpmix, config.dialogueBoost, config.bassBoost, config.nightMode, hasAudioDsp]);

  return (
    <div className="sony-vfd-window p-4 sm:p-5 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] theme-text-primary">
              5.1 Surround Output Meter
            </span>
            <span className="rounded-[6px] border border-white/15 bg-white/[0.06] px-2 py-0.5 font-mono text-[10px] theme-accent-text">
              {layoutLabel} · {bitrateLabel}
            </span>
          </div>
          <div className="text-[11px] theme-text-muted">
            Click a channel bar to mute or press <span className="font-mono text-white/75">S</span> to solo · Simulated preview of active DSP routing.
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SCENE_OPTIONS.map((opt) => {
            const active = scene === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  void playPs5Sound('nav');
                  if (opt.id === 'sweep') {
                    lastSweepStepRef.current = -1;
                    ensureToneContext();
                    if (!isSimulating) onToggleSim();
                  }
                  setScene(opt.id);
                }}
                className={`px-2.5 py-1 rounded-[7px] font-mono text-[10px] border transition-colors cursor-pointer ${
                  active
                    ? 'bg-white text-[#040507] border-white font-semibold'
                    : 'bg-white/[0.04] theme-text-secondary border-white/12 hover:bg-white/[0.08] hover:theme-text-primary'
                }`}
              >
                {opt.label}
              </button>
            );
          })}

          {scene === 'sweep' && (
            <button
              type="button"
              aria-pressed={tonesEnabled}
              aria-label={tonesEnabled ? 'Mute sweep test tones' : 'Enable sweep test tones'}
              onClick={() => {
                const next = !tonesEnabled;
                setTonesEnabled(next);
                if (next) ensureToneContext();
              }}
              title={tonesEnabled ? 'Test tones on (Web Audio)' : 'Test tones muted'}
              className={`inline-flex items-center gap-1 px-2 h-7 rounded-[7px] border font-mono text-[10px] cursor-pointer transition-colors ${
                tonesEnabled
                  ? 'border-white/40 bg-white/12 text-white'
                  : 'border-white/12 bg-white/[0.03] theme-text-muted hover:text-white'
              }`}
            >
              {tonesEnabled ? (
                <Volume2 className="w-3 h-3" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3 h-3" aria-hidden="true" />
              )}
              <span>{tonesEnabled ? 'Tone' : 'Muted'}</span>
            </button>
          )}

          <div
            role="group"
            aria-label="DSP A/B Audition"
            className="inline-flex rounded-[7px] border border-white/12 bg-black/50 p-0.5 ml-0.5"
          >
            {(['raw', 'dsp'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setAbMode(m);
                  playDspAudition(m);
                }}
                title={m === 'raw' ? 'Audition dry un-EQed test signal' : 'Audition live Web Audio Dialogue, Bass, and DRC chain'}
                className={`px-2 py-0.5 rounded-[5px] font-mono text-[9.5px] uppercase cursor-pointer transition-colors ${
                  abMode === m
                    ? 'bg-white/16 text-white'
                    : 'theme-text-muted hover:text-white'
                }`}
              >
                {m === 'raw' ? 'A·Raw' : 'B·DSP'}
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-label={isSimulating ? 'Pause level meter' : 'Resume level meter'}
            onClick={onToggleSim}
            className="sony-btn-secondary w-7 h-7 inline-flex items-center justify-center cursor-pointer ml-1"
            title={isSimulating ? 'Pause meter' : 'Resume meter'}
          >
            {isSimulating ? (
              <Pause className="w-3 h-3" aria-hidden="true" />
            ) : (
              <Play className="w-3 h-3" aria-hidden="true" />
            )}
          </button>

          {anyMuteOrSolo && (
            <button
              type="button"
              onClick={resetMixer}
              className="sony-btn-secondary inline-flex items-center gap-1 px-2.5 h-7 font-mono text-[10px] cursor-pointer"
              title="Clear mute and solo states"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              Unmute
            </button>
          )}
        </div>
      </div>

      {/* Main Meter Deck + Spatial 5.1 Room Ring */}
      <div className="grid grid-cols-1 md:grid-cols-[1fr_144px] gap-4 items-stretch">
        {/* 6-Channel Discrete Segmented LED Meter Bank */}
        <div className="rounded-[10px] border border-white/10 bg-black/55 px-3 py-3.5 sm:px-4 flex gap-2.5 sm:gap-3">
          {/* dBFS Scale Rail */}
          <div
            aria-hidden="true"
            className="hidden sm:flex flex-col justify-between py-0.5 pb-12 text-right font-mono text-[9px] tabular-nums theme-text-muted w-6 shrink-0 select-none"
          >
            {DB_TICKS.map((lbl) => (
              <span key={lbl}>{lbl}</span>
            ))}
          </div>

          {/* 6 Discrete Channels: L, R, C, LFE, Ls, Rs */}
          <div className="grid grid-cols-6 gap-2 sm:gap-3 flex-1 min-w-0">
            {CHANNELS.map((ch) => {
              const audible = isChannelAudible(ch.id);
              const rawVal = levels[ch.id] ?? 0;
              const peakVal = peaks[ch.id] ?? 0;
              const dbVal = rawVal > 0.005 ? 20 * Math.log10(Math.min(1, rawVal)) : -48;
              const normLevel = audible ? dbToNormalized(dbVal) : 0;
              const peakDb = peakVal > 0.005 ? 20 * Math.log10(Math.min(1, peakVal)) : -48;
              const normPeak = audible ? dbToNormalized(peakDb) : 0;
              const litCount = Math.round(normLevel * SEGMENTS);
              const peakIdx = normPeak > 0.02 ? Math.min(SEGMENTS - 1, Math.round(normPeak * (SEGMENTS - 1))) : -1;
              const isMuted = muted[ch.id] || (solo !== null && solo !== ch.id);
              const isSolo = solo === ch.id;
              const isClipping = audible && rawVal >= 0.9;

              return (
                <div key={ch.id} className="flex flex-col items-center gap-2 min-w-0">
                  {/* Clickable LED Column (toggles Mute) */}
                  <button
                    type="button"
                    onClick={() => toggleMute(ch.id)}
                    aria-label={`${ch.role} (${ch.id}) — ${isMuted ? 'muted, click to unmute' : `${linearToDbLabel(rawVal)} dB, click to mute`}`}
                    aria-pressed={isMuted}
                    className={`w-full max-w-[44px] h-[118px] rounded-[6px] border p-1 flex flex-col-reverse gap-[2.5px] transition-[border-color,opacity,background-color] cursor-pointer ${
                      isSolo
                        ? 'border-white/55 bg-white/[0.06]'
                        : isMuted
                        ? 'border-white/10 bg-black/70 opacity-45'
                        : isClipping
                        ? 'border-amber-400/55 bg-black/60'
                        : 'border-white/12 bg-black/60 hover:border-white/30'
                    }`}
                    title={`${ch.role} — Click to ${isMuted ? 'unmute' : 'mute'}`}
                  >
                    {Array.from({ length: SEGMENTS }, (_, idx) => {
                      const isLit = idx < litCount;
                      const isPeakCap = idx === peakIdx && idx >= litCount;
                      const colorClass =
                        idx >= SEGMENTS - 2
                          ? 'bg-red-400 shadow-[0_0_6px_rgba(248,113,113,0.75)]'
                          : idx >= SEGMENTS - 5
                          ? 'bg-amber-300 shadow-[0_0_5px_rgba(252,211,77,0.6)]'
                          : 'bg-white shadow-[0_0_5px_rgba(255,255,255,0.45)]';

                      return (
                        <span
                          key={idx}
                          className={`block w-full flex-1 rounded-[1.5px] transition-opacity duration-75 ${
                            isLit || isPeakCap ? colorClass : 'bg-white/[0.06]'
                          } ${isPeakCap ? 'opacity-90' : ''}`}
                        />
                      );
                    })}
                  </button>

                  {/* dB readout + Channel Label + Solo toggle */}
                  <div className="w-full text-center space-y-1">
                    <div
                      className={`font-mono text-[9.5px] tabular-nums leading-none ${
                        isMuted
                          ? 'theme-text-muted'
                          : isClipping
                          ? 'text-amber-300'
                          : 'theme-text-secondary'
                      }`}
                    >
                      {isMuted ? 'MUTE' : `${linearToDbLabel(rawVal)}`}
                    </div>
                    <div className="flex items-center justify-center gap-1">
                      <span
                        className={`font-mono text-[11px] font-semibold tracking-[0.02em] ${
                          isMuted ? 'theme-text-muted line-through' : 'theme-text-primary'
                        }`}
                      >
                        {ch.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => toggleSolo(ch.id)}
                        aria-label={`Solo ${ch.role} (${ch.id})`}
                        aria-pressed={isSolo}
                        className={`w-4 h-4 rounded-[4px] border font-mono text-[8.5px] font-bold inline-flex items-center justify-center transition-colors cursor-pointer ${
                          isSolo
                            ? 'bg-white text-[#040507] border-white'
                            : 'bg-white/[0.04] text-white/55 border-white/15 hover:text-white hover:border-white/35'
                        }`}
                        title={`Solo ${ch.id}`}
                      >
                        S
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Minimal HT-IV300 5.1 Spatial Speaker Ring */}
        <div className="rounded-[10px] border border-white/10 bg-black/55 p-3 flex flex-col items-center justify-between gap-2">
          <div className="font-mono text-[9.5px] uppercase tracking-[0.1em] theme-text-muted">
            Speaker Field
          </div>
          <svg viewBox="0 0 120 104" className="w-full max-w-[124px] h-auto" aria-hidden="true">
            {/* Subtle listening zone arcs */}
            <circle
              cx="60"
              cy="52"
              r="42"
              fill="none"
              stroke="rgba(255,255,255,0.09)"
              strokeDasharray="2 3"
              strokeWidth="1"
            />
            <circle
              cx="60"
              cy="52"
              r="6"
              fill="rgba(255,255,255,0.12)"
              stroke="rgba(255,255,255,0.35)"
              strokeWidth="1"
            />
            {CHANNELS.map((ch) => {
              const audible = isChannelAudible(ch.id);
              const rawVal = audible ? levels[ch.id] ?? 0 : 0;
              const radius = ch.id === 'LFE' ? 11 + rawVal * 8 : 7 + rawVal * 7;
              const fillOpacity = audible ? 0.1 + rawVal * 0.45 : 0.03;
              return (
                <g
                  key={ch.id}
                  onClick={() => toggleMute(ch.id)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={ch.cx}
                    cy={ch.cy}
                    r={radius}
                    fill={`rgba(255, 255, 255, ${fillOpacity.toFixed(2)})`}
                    stroke={audible ? `rgba(255, 255, 255, ${(0.25 + rawVal * 0.65).toFixed(2)})` : 'rgba(255,255,255,0.14)'}
                    strokeWidth={solo === ch.id ? 1.8 : 1}
                  />
                  <text
                    x={ch.cx}
                    y={ch.cy + 3}
                    textAnchor="middle"
                    className="font-mono text-[8px] font-semibold"
                    fill={audible ? '#FFFFFF' : 'rgba(255,255,255,0.35)'}
                  >
                    {ch.id}
                  </text>
                </g>
              );
            })}
          </svg>
          <div className="font-mono text-[9px] theme-text-muted text-center">
            {solo ? `SOLO: ${solo}` : effectiveUpmix === 'Off' ? 'NATIVE' : effectiveUpmix.toUpperCase()}
          </div>
        </div>
      </div>

      {/* Active FFmpeg Audio DSP Routing Strip */}
      <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-white/10">
        <span className="font-mono text-[9.5px] uppercase tracking-[0.08em] theme-text-muted mr-1">
          DSP Chain:
        </span>
        {activeDspBadges.map((badge) => (
          <span
            key={badge}
            className="rounded-[6px] border border-white/12 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] theme-text-secondary"
          >
            {badge}
          </span>
        ))}
      </div>
    </div>
  );
}
