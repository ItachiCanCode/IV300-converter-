import { type ReactNode, useRef } from 'react';
import { motion, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react';
import { useThemePerf } from '../context/ThemePerfContext';

/** Signature smooth deceleration curve: instant start, silky zero-bounce glass settle. */
export const AERO_EASE = [0.22, 1, 0.36, 1] as const;

/** Ultra-soft expo-out deceleration curve for modals, drawers, and scroll reveals. */
export const AERO_SOFT_EASE = [0.16, 1, 0.3, 1] as const;

/** Calibrated critically-damped spring for segmented controls, tabs, and hover lifts. */
export const AERO_SPRING = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 36,
  mass: 0.85,
};

/** Snappy zero-overshoot spring for tactile buttons, toggles, and active indicators. */
export const AERO_SNAPPY_SPRING = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 38,
  mass: 0.72,
};

/** Calm, weighted spring for dialogs, bottom sheets, and large card transitions. */
export const AERO_SHEET_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 34,
  mass: 0.95,
};

/**
 * Enable smooth motion whenever the user has not requested OS reduced motion
 * and has not manually picked the "Low" preset.
 */
export function useCanAnimateRich(): boolean {
  const { manualPreset } = useThemePerf();
  const prefersReduced = useReducedMotion();
  return Boolean(manualPreset !== 'low' && !prefersReduced);
}

/**
 * Silky spring-smoothed hairline reading-progress bar along the top rail edge.
 */
export function ScrollTelemetryRail() {
  const canAnimate = useCanAnimateRich();
  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 34,
    mass: 0.4,
    restDelta: 0.0005,
  });

  if (!canAnimate) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] overflow-hidden"
    >
      <motion.div
        className="h-full origin-left will-change-transform"
        style={{
          scaleX: smoothProgress,
          background:
            'linear-gradient(90deg, rgba(255,255,255,0.18) 0%, rgba(232,238,245,0.72) 65%, rgba(255,255,255,0.95) 100%)',
        }}
      />
    </div>
  );
}

/**
 * Immediate arrival — no blocking shutters or flashes.
 */
export function LaunchCurtain() {
  return null;
}

export function HeroContourLines() {
  return null;
}

/**
 * Apple keynote staggered rise reveal for hero copy and CTAs.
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
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.65, delay: Math.min(delay, 0.35), ease: AERO_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Centered Apple product-launch hero headline with SF Pro typography and gradient ink.
 */
export function KineticHeroTitle() {
  const canAnimate = useCanAnimateRich();
  const content = (
    <h1
      className="font-display font-semibold tracking-[-0.038em] leading-[1.03] text-center select-none"
      style={{ textWrap: 'balance' }}
    >
      <span
        data-text="Every movie,"
        className="block text-[clamp(2.75rem,7vw,5.6rem)] apple-headline-ink"
      >
        Every movie,
      </span>
      <span
        data-text="theater ready."
        className="block text-[clamp(2.75rem,7vw,5.6rem)] hero-stroke-text"
      >
        theater ready.
      </span>
    </h1>
  );

  if (!canAnimate) return content;

  return (
    <motion.div
      initial={{ opacity: 0, y: 22, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.72, delay: 0.08, ease: AERO_EASE }}
    >
      {content}
    </motion.div>
  );
}

/**
 * Centered Apple.com section header: quiet eyebrow, tight-tracked display title, concise subhead.
 */
export function SectionHeaderEditorial({
  num: _num,
  eyebrow,
  title,
  subtitle,
  right,
}: {
  num?: string;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center text-center gap-4 pb-2">
      {eyebrow && (
        <span className="text-[13px] font-semibold tracking-[-0.01em] theme-accent-text">
          {eyebrow}
        </span>
      )}
      <h2
        className="font-display text-[clamp(2rem,4.6vw,3.35rem)] font-semibold tracking-[-0.032em] leading-[1.07] theme-text-primary max-w-3xl"
        style={{ textWrap: 'balance' }}
      >
        {title}
      </h2>
      {subtitle && (
        <p className="text-[15px] sm:text-[17px] leading-[1.47] tracking-[-0.01em] theme-text-secondary max-w-2xl">
          {subtitle}
        </p>
      )}
      {right && <div className="pt-2">{right}</div>}
    </div>
  );
}

/**
 * Apple scroll-triggered reveal: gentle float up + micro-scale settle (compositor-only).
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
      initial={{ opacity: 0, y: 24, scale: 0.985 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.14 }}
      transition={{ duration: 0.72, delay: Math.min(delay, 0.2), ease: AERO_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Signature Apple scroll-linked parallax + gentle zoom frame for full-bleed product photography.
 */
export function AppleParallaxFrame({
  src,
  alt,
  children,
}: {
  src?: string;
  alt?: string;
  children: ReactNode;
}) {
  const canAnimate = useCanAnimateRich();
  const ref = useRef<HTMLElement | null>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const scale = useTransform(scrollYProgress, [0, 0.5, 1], [1.08, 1.02, 1.06]);
  const y = useTransform(scrollYProgress, [0, 1], ['-4%', '4%']);

  return (
    <section
      ref={ref}
      className="hero-on-dark relative w-full h-[38svh] sm:h-[46svh] min-h-[280px] max-h-[500px] overflow-hidden bg-[#000000] border-y border-white/10"
    >
      {src ? (
        <motion.img
          src={src}
          alt={alt ?? ''}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          style={canAnimate ? { scale, y } : undefined}
          className="pointer-events-none select-none absolute inset-0 h-full w-full object-cover object-center opacity-85"
        />
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(55% 65% at 50% 50%, rgba(120, 155, 220, 0.09) 0%, rgba(7, 9, 13, 0.92) 60%, #000000 100%)',
          }}
        />
      )}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#000000] via-[#000000]/30 to-[#000000]/50"
      />
      {children}
    </section>
  );
}

/**
 * Soft translucent hairline divider between Apple feature bands.
 */
export function ContourTrackDivider({ variant: _variant = 'a' }: { variant?: 'a' | 'b' | 'c' }) {
  return (
    <div
      aria-hidden="true"
      className="h-px w-full max-w-5xl mx-auto"
      style={{
        background:
          'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.16) 20%, rgba(255,255,255,0.16) 80%, transparent 100%)',
      }}
    />
  );
}

/**
 * Quiet Apple spec strip.
 */
export function ScrollScrubBand({
  text = 'H.264 High@L4.1 · 1080p Lanczos · HDR10 to SDR · AC-3, E-AC-3 & DTS 5.1 · Automatic Library Folders',
}: {
  text?: string;
}) {
  return (
    <div
      className="w-full border-y border-white/10 py-4"
      style={{ backgroundColor: 'rgba(255, 255, 255, 0.025)' }}
    >
      <div className="max-w-5xl mx-auto safe-x text-[12px] sm:text-[13px] tracking-[-0.01em] theme-text-secondary text-center">
        {text}
      </div>
    </div>
  );
}

const HIGHLIGHT_ITEMS = [
  { label: 'H.264 High@L4.1', sub: 'Native HT-IV300 USB' },
  { label: 'AC-3 & DTS 5.1', sub: 'Lossless passthrough' },
  { label: 'HDR10 → SDR', sub: 'Natural tone mapping' },
  { label: 'SHA-256 Verified', sub: 'Local & open source' },
];

/**
 * Refined Apple 4-column feature highlight bar (replaces uppercase ticker).
 */
export function VelocityTicker() {
  const canAnimate = useCanAnimateRich();
  return (
    <div className="w-full border-y border-white/10 bg-white/[0.02]">
      <div className="max-w-5xl mx-auto safe-x py-7 sm:py-9 grid grid-cols-2 md:grid-cols-4 gap-6 sm:gap-8">
        {HIGHLIGHT_ITEMS.map((item, idx) => (
          <motion.div
            key={item.label}
            initial={canAnimate ? { opacity: 0, y: 14 } : false}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.25 }}
            transition={{
              duration: 0.55,
              delay: canAnimate ? idx * 0.06 : 0,
              ease: AERO_EASE,
            }}
            className="text-center space-y-1"
          >
            <div className="font-display text-[15px] sm:text-[17px] font-semibold tracking-[-0.02em] theme-text-primary tabular-nums">
              {item.label}
            </div>
            <div className="text-[12px] sm:text-[13px] theme-text-muted">
              {item.sub}
            </div>
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/**
 * Subtle Apple hover tilt wrapper (calm 2D hover settle, no dizzy 3D spin).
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
 * Subtle tactile Apple spring wrapper for primary buttons.
 */
export function MagneticWrap({
  children,
  className = '',
}: {
  children: ReactNode;
  strength?: number;
  className?: string;
}) {
  const canAnimate = useCanAnimateRich();
  if (!canAnimate) return <div className={`inline-flex ${className}`}>{children}</div>;
  return (
    <motion.div
      whileHover={{ y: -1 }}
      whileTap={{ scale: 0.97 }}
      transition={AERO_SPRING}
      className={`inline-flex ${className}`}
    >
      {children}
    </motion.div>
  );
}
