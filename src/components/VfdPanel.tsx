import { useEffect, useRef, useState } from 'react';
import { useThemePerf } from '../context/ThemePerfContext';

interface VfdPanelProps {
  pipeline: string;
  isSimulating: boolean;
  onToggleSim: () => void;
  targetResolution: string;
  audioSummary: string;
}

type VisualizerMode = 'spectrum' | 'waveform';

const CHANNELS = ['L', 'C', 'R', 'LS', 'LFE', 'RS'] as const;
const LED_BLOCKS = 32;
const LED_INDICES = Array.from({ length: LED_BLOCKS }, (_, i) => i);
const BAND_COUNT = 32;
const BAND_SEGMENTS = 14;
const FREQ_LABELS = ['32', '125', '500', '2K', '8K', '16K'] as const;

export function VfdPanel({
  pipeline,
  isSimulating,
  onToggleSim,
  targetResolution,
  audioSummary,
}: VfdPanelProps) {
  const { presetSpec } = useThemePerf();
  const isStaticPerf = presetSpec.bgFrameCapFps === 0;
  const [vizMode, setVizMode] = useState<VisualizerMode>('spectrum');
  const [tick, setTick] = useState(0);
  const [litBlocks, setLitBlocks] = useState(() =>
    Math.max(1, Math.round((64.8 / 100) * LED_BLOCKS))
  );

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const vizModeRef = useRef<VisualizerMode>(vizMode);
  vizModeRef.current = vizMode;

  const pctRef = useRef(64.8);
  const barRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const tickRef = useRef(0);
  const litRef = useRef(litBlocks);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);
  const phaseRef = useRef(0);

  // Persistent FFT-style analyzer state (no React re-renders per frame)
  const bandsRef = useRef<Float32Array>(new Float32Array(BAND_COUNT));
  const peaksRef = useRef<Float32Array>(new Float32Array(BAND_COUNT));
  const peakHoldRef = useRef<Float32Array>(new Float32Array(BAND_COUNT));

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
    const scale = energyScaleRef.current;
    const mainRgb = cpuMode ? '255, 176, 0' : '255, 255, 255';
    const midRgb = cpuMode ? '224, 152, 24' : '191, 200, 212';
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

      for (let i = 0; i < BAND_COUNT; i++) {
        const norm = i / (BAND_COUNT - 1);
        let targetVal = 0.03;

        if (active) {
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
          const raw = (subBass + vocalMid + trebleAir + ripple) * scale;
          targetVal = staticSnapshot
            ? Math.min(0.92, Math.max(0.14, raw))
            : Math.min(1, Math.max(0.06, raw));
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

        // Floating peak-hold cap physics
        if (staticSnapshot) {
          peaks[i] = Math.min(1, nextVal + 0.08);
          peakHold[i] = 0.25;
        } else if (nextVal >= peaks[i]) {
          peaks[i] = nextVal;
          peakHold[i] = 0.32;
        } else if (peakHold[i] > 0) {
          peakHold[i] -= dt;
        } else {
          peaks[i] = Math.max(0, peaks[i] - dt * 0.52);
        }

        const litSegs = active
          ? Math.max(1, Math.round(nextVal * BAND_SEGMENTS))
          : 0;
        const peakSeg = active
          ? Math.min(BAND_SEGMENTS - 1, Math.floor(peaks[i] * BAND_SEGMENTS))
          : -1;
        const x = i * (barW + gapX);

        for (let s = 0; s < BAND_SEGMENTS; s++) {
          const y = cssH - 2 - (s + 1) * segH - s * segGapY;
          const isLit = s < litSegs;
          const isPeak = s === peakSeg && peakSeg > 0 && active;
          const segRatio = s / (BAND_SEGMENTS - 1);

          if (isPeak) {
            ctx.fillStyle = `rgba(${mainRgb}, 0.96)`;
            ctx.shadowColor = `rgba(${mainRgb}, 0.65)`;
            ctx.shadowBlur = 6;
          } else if (isLit) {
            const alpha = segRatio > 0.72 ? 0.9 : segRatio > 0.38 ? 0.68 : 0.44;
            ctx.fillStyle =
              segRatio > 0.72
                ? `rgba(${mainRgb}, ${alpha})`
                : `rgba(${midRgb}, ${alpha})`;
            ctx.shadowColor =
              segRatio > 0.72 ? `rgba(${mainRgb}, 0.35)` : 'transparent';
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
      return;
    }

    // WAVEFORM MODE: Smooth dual-trace VFD oscilloscope
    const midY = cssH / 2;
    const samples = Math.max(64, Math.min(180, Math.floor(cssW / 3)));

    // Faint center zero-axis line
    ctx.strokeStyle = `rgba(${mainRgb}, 0.14)`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(midY) + 0.5);
    ctx.lineTo(cssW, Math.round(midY) + 0.5);
    ctx.stroke();

    const drawTrace = (
      freqA: number,
      freqB: number,
      speed: number,
      ampRatio: number,
      strokeStyle: string,
      lineWidth: number,
      glowAlpha: number
    ) => {
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const x = u * cssW;
        // Windowed edge taper so wave settles cleanly at glass boundaries
        const windowEnv = Math.sin(u * Math.PI);
        const env = Math.pow(windowEnv, 0.75);
        let yOffset = 0;

        if (active) {
          const w1 = Math.sin(u * Math.PI * freqA - phase * speed);
          const w2 = 0.52 * Math.sin(u * Math.PI * freqB + phase * (speed * 1.45));
          const w3 = 0.24 * Math.cos(u * Math.PI * (freqA * 2.1) - phase * (speed * 2.1));
          const breathe = 0.72 + 0.28 * Math.sin(phase * 1.8);
          yOffset = (w1 + w2 + w3) * 0.58 * env * breathe * (cssH * ampRatio) * scale;
        } else {
          // Subtle standby flatline micro-shimmer
          yOffset = 0;
        }

        const y = midY + yOffset;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }

      ctx.strokeStyle = strokeStyle;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      if (glowAlpha > 0 && active) {
        ctx.shadowColor = `rgba(${mainRgb}, ${glowAlpha})`;
        ctx.shadowBlur = 10;
      } else {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
      }
      ctx.stroke();
    };

    // Subtle fill envelope beneath primary trace when active
    if (active) {
      ctx.beginPath();
      ctx.moveTo(0, midY);
      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const x = u * cssW;
        const env = Math.pow(Math.sin(u * Math.PI), 0.75);
        const w1 = Math.sin(u * Math.PI * 6.0 - phase * 4.2);
        const w2 = 0.52 * Math.sin(u * Math.PI * 11.5 + phase * 6.1);
        const w3 = 0.24 * Math.cos(u * Math.PI * 12.6 - phase * 8.8);
        const breathe = 0.72 + 0.28 * Math.sin(phase * 1.8);
        const y = midY + (w1 + w2 + w3) * 0.58 * env * breathe * (cssH * 0.42) * scale;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(cssW, midY);
      ctx.closePath();
      const grad = ctx.createLinearGradient(0, 0, 0, cssH);
      grad.addColorStop(0, `rgba(${mainRgb}, 0.14)`);
      grad.addColorStop(0.5, `rgba(${mainRgb}, 0.03)`);
      grad.addColorStop(1, `rgba(${mainRgb}, 0.14)`);
      ctx.fillStyle = grad;
      ctx.fill();
    }

    // Secondary surround echo trace
    drawTrace(
      4.5,
      9.0,
      3.1,
      0.34,
      `rgba(${midRgb}, ${active ? 0.36 : 0.16})`,
      1.1,
      0
    );
    // Primary bright phosphor trace
    drawTrace(
      6.0,
      11.5,
      4.2,
      0.42,
      `rgba(${mainRgb}, ${active ? 0.96 : 0.28})`,
      active ? 1.85 : 1.1,
      0.55
    );
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
  };

  // Re-draw static snapshot immediately whenever mode, simulation toggle, or pipeline changes
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!isSimulating || isStaticPerf || prefersReduced) {
      drawVisualizerFrame(isSimulating, 0.016, phaseRef.current || 1.25, true);
    }
  }, [vizMode, isSimulating, isStaticPerf, pipeline, audioSummary]);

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
                {isSimulating ? 'FILE 2 OF 5 · H.264 HIGH' : 'READY FOR QUEUE'}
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
          <div className="flex items-center justify-between text-[9px] font-mono tracking-[0.12em] uppercase text-[#7E8898] mb-1.5">
            <span>
              {vizMode === 'spectrum'
                ? 'AUDIO SPECTRUM · 32-BAND FFT'
                : 'AUDIO WAVEFORM · DUAL TRACE'}
            </span>
            <span className="tabular-nums text-[#9AA3AE]">
              {isSimulating ? '48 KHZ · LIVE' : 'IDLE'}
            </span>
          </div>

          <div className="rounded-[2px] border border-white/10 bg-[#040507]/80 px-2 py-1.5">
            <canvas
              ref={canvasRef}
              aria-label={
                vizMode === 'spectrum'
                  ? 'Real-time 32-band audio frequency spectrum visualizer'
                  : 'Real-time dual-trace audio waveform visualizer'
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
