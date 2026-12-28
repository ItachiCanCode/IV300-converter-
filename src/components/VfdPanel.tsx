import { useEffect, useRef, useState } from 'react';
import { useThemePerf } from '../context/ThemePerfContext';

interface VfdPanelProps {
  pipeline: string;
  isSimulating: boolean;
  onToggleSim: () => void;
  targetResolution: string;
  audioSummary: string;
}

const CHANNELS = ['L', 'C', 'R', 'LS', 'LFE', 'RS'] as const;
const LED_BLOCKS = 32;
const LED_INDICES = Array.from({ length: LED_BLOCKS }, (_, i) => i);

export function VfdPanel({
  pipeline,
  isSimulating,
  onToggleSim,
  targetResolution,
  audioSummary,
}: VfdPanelProps) {
  const { presetSpec } = useThemePerf();
  const isStaticPerf = presetSpec.bgFrameCapFps === 0;
  const [tick, setTick] = useState(0);
  const [litBlocks, setLitBlocks] = useState(() => Math.max(1, Math.round((64.8 / 100) * LED_BLOCKS)));
  const pctRef = useRef(64.8);
  const barRef = useRef<HTMLDivElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);
  const tickRef = useRef(0);
  const litRef = useRef(litBlocks);
  const rafRef = useRef<number | null>(null);
  const lastTsRef = useRef<number | null>(null);

  // Smooth 60fps continuous progress sweep via GPU transform + quantized React state (~3Hz)
  useEffect(() => {
    if (!isSimulating) {
      lastTsRef.current = null;
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (barRef.current) barRef.current.style.transform = 'scaleX(0)';
      if (readoutRef.current) readoutRef.current.textContent = '0.0%';
      return;
    }

    if (barRef.current) {
      barRef.current.style.transform = `scaleX(${(pctRef.current / 100).toFixed(4)})`;
    }
    if (readoutRef.current) {
      readoutRef.current.textContent = `${pctRef.current.toFixed(1)}%`;
    }

    // On Low performance preset, avoid spinning a 60fps rAF loop
    if (isStaticPerf) {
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
      const dt = Math.min(0.1, (ts - lastTsRef.current) / 1000);
      lastTsRef.current = ts;

      const next = pctRef.current + dt * 2.8;
      pctRef.current = next >= 99.6 ? 10.0 : next;

      if (barRef.current) {
        barRef.current.style.transform = `scaleX(${(pctRef.current / 100).toFixed(4)})`;
      }
      if (readoutRef.current) {
        readoutRef.current.textContent = `${pctRef.current.toFixed(1)}%`;
      }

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

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibility);
    }
    if (typeof document === 'undefined' || !document.hidden) {
      rafRef.current = requestAnimationFrame(step);
    }
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibility);
      }
      lastTsRef.current = null;
    };
  }, [isSimulating, isStaticPerf]);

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
          <span className="font-mono tabular-nums theme-text-primary whitespace-nowrap">{targetResolution}</span>
          <span aria-hidden="true" className="theme-text-muted">·</span>
          <span className="truncate">{audioSummary}</span>
        </div>

        <button
          type="button"
          onClick={onToggleSim}
          className="sony-btn-secondary px-3 py-1 text-[10px] tracking-[0.1em] uppercase whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline focus-visible:outline-1"
        >
          {isSimulating ? 'Pause Display' : 'Animate Display'}
        </button>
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
                  ? idx === tick || idx === (tick + 1) % 6 || ((ch === 'L' || ch === 'C' || ch === 'R') && tick % 2 === 0)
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

        {/* Continuous Flowing Light Meter + Segmented LED Groove */}
        <div className="relative z-10 mt-4 pt-3 border-t border-white/10 space-y-1.5">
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
