import { type ReactNode } from 'react';
import { motion, useReducedMotion, useScroll } from 'motion/react';
import { useThemePerf } from '../context/ThemePerfContext';

/** Calm, gentle easing curve for comfortable, non-distracting fades. */
export const AERO_EASE = [0.25, 0.1, 0.25, 1] as const;

export const AERO_SPRING = {
  type: 'tween' as const,
  duration: 0.2,
  ease: AERO_EASE,
};

/**
 * Only allow subtle fades when the user has not requested reduced motion
 * and has not manually picked the "Low" preset.
 */
export function useCanAnimateRich(): boolean {
  const { manualPreset } = useThemePerf();
  const prefersReduced = useReducedMotion();
  return Boolean(manualPreset !== 'low' && !prefersReduced);
}

/**
 * Quiet, steady 2px reading-progress hairline along the header bottom edge.
 * No glow shadow or spring bounce.
 */
export function ScrollTelemetryRail() {
  const canAnimate = useCanAnimateRich();
  const { scrollYProgress } = useScroll();

  if (!canAnimate) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
      style={{ backgroundColor: 'rgba(var(--accent-rgb), 0.10)' }}
    >
      <motion.div
        className="h-full origin-left"
        style={{
          scaleX: scrollYProgress,
          backgroundColor: 'var(--accent-color)',
          opacity: 0.75,
        }}
      />
    </div>
  );
}

/**
 * Disabled launch curtain — site opens immediately without flashing shutters.
 */
export function LaunchCurtain() {
  return null;
}

/**
 * Disabled animated contour strokes behind the hero to keep photography crisp and calm.
 */
export function HeroContourLines() {
  return null;
}

/**
 * Gentle, calm opacity reveal without vertical jumping or skewing.
 */
export function KineticLineReveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const canAnimate = useCanAnimateRich();
  if (!canAnimate) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.28, delay: Math.min(delay, 0.2), ease: AERO_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Rock-steady monumental hero title — zero scroll drift or opposing motion.
 */
export function KineticHeroTitle() {
  return (
    <h1 className="font-display font-extrabold tracking-[-0.045em] leading-[0.9] uppercase select-none">
      <span className="block text-[clamp(3.1rem,9.2vw,7.4rem)] text-white">
        IV300
      </span>
      <span className="block text-[clamp(2.6rem,7.8vw,6.2rem)] hero-stroke-text">
        Cinema
      </span>
      <span className="block text-[clamp(2.6rem,7.8vw,6.2rem)] text-white">
        Engine<span className="theme-accent-text">.</span>
      </span>
    </h1>
  );
}

/**
 * Editorial open-canvas section masthead with oversized index numeral and hairline rule.
 */
export function SectionHeaderEditorial({
  num,
  title,
  subtitle,
  right,
}: {
  num: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b theme-border">
      <div className="flex items-end gap-4 sm:gap-6 min-w-0">
        <span
          aria-hidden="true"
          className="font-display text-4xl sm:text-6xl font-extrabold leading-none tracking-[-0.05em] hero-stroke-text tabular-nums select-none shrink-0"
        >
          {num}
        </span>
        <div className="min-w-0 space-y-1">
          <h2 className="font-display text-2xl sm:text-4xl font-extrabold uppercase tracking-[-0.03em] leading-none theme-text-primary">
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs sm:text-sm theme-text-secondary">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {right && <div className="shrink-0">{right}</div>}
    </div>
  );
}

/**
 * Calm fade-only section entrance — zero vertical slide, zero zoom, zero clip jump.
 */
export function AeroClipReveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const canAnimate = useCanAnimateRich();
  if (!canAnimate) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      whileInView={{ opacity: 1 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.3, delay: Math.min(delay, 0.12), ease: AERO_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Clean static hairline section divider.
 */
export function ContourTrackDivider({ variant: _variant = 'a' }: { variant?: 'a' | 'b' | 'c' }) {
  return (
    <div
      aria-hidden="true"
      className="h-px w-full"
      style={{ backgroundColor: 'var(--app-border)' }}
    />
  );
}

/**
 * Static subtle hairline statement band (replaces the dizzying scroll-scrubbed marquee).
 */
export function ScrollScrubBand({
  text = 'H.264 High@L4.1 · 1080p Lanczos · HDR10 → SDR · Dolby & DTS · Plex Naming',
}: {
  text?: string;
}) {
  return (
    <div
      className="w-full border-y theme-border py-3.5"
      style={{ backgroundColor: 'rgba(var(--accent-rgb), 0.03)' }}
    >
      <div className="max-w-6xl xl:max-w-7xl mx-auto safe-x font-mono text-[10px] sm:text-[11px] uppercase tracking-[0.14em] theme-text-secondary text-center">
        {text}
      </div>
    </div>
  );
}

const TICKER_ITEMS = [
  'H.264 High@L4.1',
  '1080p Lanczos',
  'HDR10 → SDR',
  'Dolby & DTS',
  'Plex Naming',
  'GPU Auto-Detect',
  'Android 7.0–17',
  'SHA-256 Verified',
];

/**
 * Calm, completely static spec strip (replaces the moving/skewing velocity marquee).
 */
export function VelocityTicker() {
  return (
    <div
      className="w-full border-y theme-border py-3.5"
      style={{ backgroundColor: 'rgba(var(--accent-rgb), 0.035)' }}
    >
      <div className="max-w-6xl xl:max-w-7xl mx-auto safe-x flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[10px] sm:text-[11px] font-mono tracking-[0.1em] uppercase theme-text-secondary">
        {TICKER_ITEMS.map((item, idx) => (
          <span key={item} className="inline-flex items-center gap-6 whitespace-nowrap">
            <span>{item}</span>
            {idx < TICKER_ITEMS.length - 1 && (
              <span aria-hidden="true" className="hidden sm:inline theme-accent-text opacity-60">
                ·
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * Calm static wrapper (replaces 3D tilt and moving glare so previews stay steady).
 */
export function TelemetryStage3D({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}) {
  return <div className={className}>{children}</div>;
}

/**
 * Calm static wrapper (replaces pointer-pulling magnetic buttons).
 */
export function MagneticWrap({
  children,
  className = '',
}: {
  children: ReactNode;
  strength?: number;
  className?: string;
}) {
  return <div className={`inline-flex ${className}`}>{children}</div>;
}
