import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  motion,
  useAnimationFrame,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
} from 'motion/react';
import { useThemePerf } from '../context/ThemePerfContext';

/** Aggressive fast-out deceleration curve evoking precision racing telemetry. */
export const AERO_EASE = [0.16, 1, 0.3, 1] as const;

export const AERO_SPRING = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 28,
  mass: 0.65,
};

/**
 * Only suppress choreography if the OS explicitly requests reduced motion
 * OR the user manually clicked the "Low" preset in Settings.
 * (Auto-detected software GPUs in preview sandboxes keep animations alive.)
 */
export function useCanAnimateRich(): boolean {
  const { manualPreset } = useThemePerf();
  const prefersReduced = useReducedMotion();
  return Boolean(manualPreset !== 'low' && !prefersReduced);
}

function useIsFinePointer(): boolean {
  const [fine, setFine] = useState(true);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const sync = () => setFine(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  return fine;
}

/**
 * Razor-thin spring-damped scroll progress bar pinned along the header bottom edge.
 */
export function ScrollTelemetryRail() {
  const canAnimate = useCanAnimateRich();
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001,
  });

  if (!canAnimate) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2.5px] overflow-hidden"
      style={{ backgroundColor: 'rgba(var(--accent-rgb), 0.14)' }}
    >
      <motion.div
        className="h-full origin-left will-change-transform"
        style={{
          scaleX,
          background:
            'linear-gradient(90deg, rgba(var(--accent-rgb), 0.45) 0%, var(--accent-color) 80%, #ffffff 100%)',
          boxShadow: '0 0 12px rgba(var(--accent-rgb), 0.75)',
        }}
      />
    </div>
  );
}

/**
 * Unmistakable dual-layer liquid cursor lens (crisp kinetic ring + soft morphing blob)
 * sitting in the foreground layer (z-40, pointer-events-none) so it glides visibly across
 * every card, headline, and button — expanding magnetically when hovering interactive targets.
 */
export function LiquidCursorField() {
  const canAnimate = useCanAnimateRich();
  const isFine = useIsFinePointer();
  const { theme } = useThemePerf();

  const rawX = useMotionValue(-300);
  const rawY = useMotionValue(-300);
  const visible = useMotionValue(0);
  const ringScaleRaw = useMotionValue(1);

  const dotX = useSpring(rawX, { stiffness: 680, damping: 38, mass: 0.25 });
  const dotY = useSpring(rawY, { stiffness: 680, damping: 38, mass: 0.25 });
  const blobX = useSpring(rawX, { stiffness: 120, damping: 22, mass: 0.65 });
  const blobY = useSpring(rawY, { stiffness: 120, damping: 22, mass: 0.65 });
  const smoothOpacity = useSpring(visible, { stiffness: 200, damping: 26 });
  const ringScale = useSpring(ringScaleRaw, { stiffness: 320, damping: 24 });

  useEffect(() => {
    if (!canAnimate || !isFine) return;
    const onMove = (e: PointerEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
      visible.set(1);
      const target = e.target as HTMLElement | null;
      const isInteractive = Boolean(
        target?.closest('a, button, input, select, [role="tab"], [role="button"]')
      );
      ringScaleRaw.set(isInteractive ? 1.85 : 1);
    };
    const onLeave = () => visible.set(0);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, [canAnimate, isFine, rawX, rawY, visible, ringScaleRaw]);

  if (!canAnimate || !isFine) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-40 overflow-hidden"
    >
      {/* Trailing soft liquid blob aura */}
      <motion.div
        className="liquid-blob-cursor absolute left-0 top-0 -ml-[130px] -mt-[130px] h-[260px] w-[260px] will-change-transform"
        style={{
          x: blobX,
          y: blobY,
          opacity: smoothOpacity,
          mixBlendMode: theme === 'light' ? 'multiply' : 'screen',
          background:
            theme === 'light'
              ? 'radial-gradient(circle, rgba(var(--accent-rgb), 0.14) 0%, rgba(var(--accent-rgb), 0.04) 48%, transparent 72%)'
              : 'radial-gradient(circle, rgba(var(--accent-rgb), 0.28) 0%, rgba(var(--accent-rgb), 0.09) 45%, transparent 72%)',
        }}
      />
      {/* Snappy precision ring that expands over buttons & links */}
      <motion.div
        className="absolute left-0 top-0 -ml-[18px] -mt-[18px] h-[36px] w-[36px] rounded-full will-change-transform"
        style={{
          x: dotX,
          y: dotY,
          scale: ringScale,
          opacity: smoothOpacity,
          border: '1.5px solid var(--accent-color)',
          boxShadow: '0 0 18px rgba(var(--accent-rgb), 0.35)',
        }}
      />
    </div>
  );
}

/**
 * Dramatic non-blocking dual-panel diagonal launch curtain (~1.05s total).
 * Displays a crisp drawing contour line & "00 → 100" count, then sweeps diagonally open.
 */
export function LaunchCurtain() {
  const canAnimate = useCanAnimateRich();
  const [pct, setPct] = useState(0);
  const [done, setDone] = useState(!canAnimate);

  useEffect(() => {
    if (!canAnimate) {
      setDone(true);
      return;
    }
    const start = performance.now();
    const countDuration = 420;
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / countDuration);
      setPct(Math.round((1 - Math.pow(1 - t, 3)) * 100));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const doneTimer = window.setTimeout(() => setDone(true), 1250);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(doneTimer);
    };
  }, [canAnimate]);

  if (!canAnimate || done) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden"
    >
      {/* Top diagonal shutter */}
      <motion.div
        initial={{ y: '0%' }}
        animate={{ y: '-112%' }}
        transition={{ duration: 0.68, delay: 0.48, ease: AERO_EASE }}
        className="absolute inset-0 flex flex-col items-center justify-center gap-4"
        style={{
          backgroundColor: 'var(--app-canvas)',
          clipPath: 'polygon(0 0, 100% 0, 100% 88%, 0 100%)',
          borderBottom: '2px solid var(--accent-color)',
        }}
      >
        <div className="flex items-end gap-4">
          <span className="font-display text-4xl sm:text-6xl font-bold tracking-[-0.04em] theme-text-primary">
            IV300
          </span>
          <span className="font-mono text-lg sm:text-2xl tabular-nums theme-accent-text pb-1">
            {String(pct).padStart(2, '0')}
          </span>
        </div>
        <svg
          width="260"
          height="34"
          viewBox="0 0 260 34"
          fill="none"
          className="max-w-[78vw] overflow-visible"
        >
          <path
            d="M4 26 C56 26, 84 6, 130 16 C176 26, 204 6, 256 8"
            stroke="var(--app-border)"
            strokeWidth="1.5"
          />
          <motion.path
            d="M4 26 C56 26, 84 6, 130 16 C176 26, 204 6, 256 8"
            stroke="var(--accent-color)"
            strokeWidth="2.5"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.46, ease: AERO_EASE }}
          />
        </svg>
      </motion.div>
    </div>
  );
}

/**
 * Animated aerodynamic telemetry contour curves sweeping behind the hero.
 * Continuously animates glowing racing-line strokes at 60fps.
 */
export function HeroContourLines() {
  const canAnimate = useCanAnimateRich();
  const { scrollYProgress } = useScroll();
  const yShift = useTransform(scrollYProgress, [0, 0.5], [0, -80]);

  if (!canAnimate) return null;

  return (
    <motion.div
      aria-hidden="true"
      style={{ y: yShift }}
      className="pointer-events-none absolute -inset-x-6 -top-10 bottom-0 -z-10 overflow-hidden will-change-transform"
    >
      <svg
        viewBox="0 0 1200 320"
        preserveAspectRatio="none"
        className="w-full h-full opacity-90"
        fill="none"
      >
        {/* Base subtle wireframe contours */}
        <path
          d="M-20 260 C220 240, 380 40, 680 120 C940 190, 1060 30, 1230 60"
          stroke="rgba(var(--accent-rgb), 0.16)"
          strokeWidth="1.2"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M-20 290 C280 280, 440 90, 740 160 C980 215, 1090 70, 1230 110"
          stroke="rgba(var(--accent-rgb), 0.10)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        {/* Flowing glowing telemetry pulse strokes */}
        <path
          d="M-20 260 C220 240, 380 40, 680 120 C940 190, 1060 30, 1230 60"
          stroke="var(--accent-color)"
          strokeWidth="2.2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="hero-contour-pulse"
        />
        <path
          d="M-20 290 C280 280, 440 90, 740 160 C980 215, 1090 70, 1230 110"
          stroke="rgba(var(--accent-rgb), 0.65)"
          strokeWidth="1.6"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          className="hero-contour-pulse-slow"
        />
      </svg>
    </motion.div>
  );
}

/**
 * Masked split-line vertical rise for headlines and editorial titles.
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
    <div className={`overflow-hidden ${className}`}>
      <motion.div
        initial={{ y: '112%', opacity: 0.001, skewY: 3.5 }}
        animate={{ y: '0%', opacity: 1, skewY: 0 }}
        transition={{ duration: 0.72, delay, ease: AERO_EASE }}
        className="will-change-transform"
      >
        {children}
      </motion.div>
    </div>
  );
}

/**
 * Dual-line scroll-parallax hero title — lines glide in opposite directions
 * as you scroll down, delivering the unmistakable landonorris.com kinetic cadence.
 */
export function KineticHeroTitle() {
  const canAnimate = useCanAnimateRich();
  const [isCompact, setIsCompact] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsCompact(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  const { scrollY } = useScroll();
  const xLine1 = useTransform(scrollY, [0, 520], [0, isCompact ? -18 : -56]);
  const xLine2 = useTransform(scrollY, [0, 520], [0, isCompact ? 20 : 64]);

  return (
    <h1 className="font-display font-extrabold tracking-[-0.045em] leading-[0.94] uppercase select-none">
      <KineticLineReveal delay={0.58}>
        <motion.span
          style={canAnimate ? { x: xLine1 } : undefined}
          className="block text-[clamp(2.5rem,7.2vw,5.4rem)] theme-text-primary will-change-transform"
        >
          IV300
        </motion.span>
      </KineticLineReveal>
      <KineticLineReveal delay={0.68}>
        <motion.span
          style={canAnimate ? { x: xLine2 } : undefined}
          className="block text-[clamp(2.25rem,6.6vw,4.9rem)] hero-stroke-text will-change-transform"
        >
          Converter
        </motion.span>
      </KineticLineReveal>
    </h1>
  );
}

/**
 * Aerodynamic angled clip-path & vertical momentum entrance when scrolled into view.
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
      initial={{
        opacity: 0,
        y: 42,
        scale: 0.975,
        clipPath: 'polygon(0 9%, 100% 0, 100% 100%, 0 100%)',
      }}
      whileInView={{
        opacity: 1,
        y: 0,
        scale: 1,
        clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 100%)',
      }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.72, delay, ease: AERO_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Bold scroll-linked aerodynamic contour line with a glowing telemetry lead marker
 * riding the curve tip as you scroll past it.
 */
export function ContourTrackDivider({ variant = 'a' }: { variant?: 'a' | 'b' | 'c' }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const canAnimate = useCanAnimateRich();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start 95%', 'end 30%'],
  });
  const pathLength = useSpring(scrollYProgress, {
    stiffness: 140,
    damping: 24,
    restDelta: 0.001,
  });

  const d =
    variant === 'a'
      ? 'M0 32 C220 32, 310 6, 560 16 C810 26, 920 36, 1200 10'
      : variant === 'b'
      ? 'M0 12 C210 34, 380 4, 650 26 C900 42, 1000 8, 1200 20'
      : 'M0 24 C260 4, 500 38, 760 16 C980 2, 1070 28, 1200 14';

  if (!canAnimate) {
    return (
      <div
        aria-hidden="true"
        className="h-px w-full"
        style={{ backgroundColor: 'var(--app-border)' }}
      />
    );
  }

  return (
    <div ref={ref} aria-hidden="true" className="relative w-full py-2 overflow-hidden">
      <svg
        viewBox="0 0 1200 44"
        preserveAspectRatio="none"
        className="w-full h-9 sm:h-11 overflow-visible"
        fill="none"
      >
        <path
          d={d}
          stroke="var(--app-border)"
          strokeWidth="1.2"
          vectorEffect="non-scaling-stroke"
        />
        <motion.path
          d={d}
          stroke="var(--accent-color)"
          strokeWidth="2.4"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          style={{
            pathLength,
            filter: 'drop-shadow(0 0 8px rgba(var(--accent-rgb), 0.7))',
          }}
        />
      </svg>
    </div>
  );
}

/**
 * Large scroll-scrubbed kinetic display band whose horizontal translation is driven
 * directly by scrollYProgress — every single scroll pixel physically moves the statement.
 */
export function ScrollScrubBand({
  text = 'H.264 HIGH@L4.1 · 1080P LANCZOS · HDR → SDR · DOLBY & DTS · PLEX NAMING',
}: {
  text?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const canAnimate = useCanAnimateRich();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start end', 'end start'],
  });
  const x = useTransform(scrollYProgress, [0, 1], ['8%', '-34%']);
  const skewX = useTransform(scrollYProgress, [0, 0.5, 1], [-4, 0, 4]);

  if (!canAnimate) return null;

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="relative -mx-4 sm:-mx-6 overflow-hidden py-3 select-none border-y theme-border"
      style={{ backgroundColor: 'rgba(var(--accent-rgb), 0.04)' }}
    >
      <motion.div
        style={{ x, skewX }}
        className="flex w-max items-center gap-6 sm:gap-8 whitespace-nowrap font-display text-lg sm:text-3xl lg:text-4xl font-extrabold uppercase tracking-[-0.03em] will-change-transform"
      >
        <span className="theme-text-primary">{text}</span>
        <span className="hero-stroke-text">{text}</span>
      </motion.div>
    </div>
  );
}

const TICKER_ITEMS = [
  'H.264 High@L4.1 · L4.2',
  '1080p Lanczos Fitting',
  'HDR10 → BT.709 Hable',
  'Dolby Digital · Plus · DTS',
  'Plex Naming Engine',
  'NVENC · QSV · AMF · VideoToolbox',
  'Android 7.0–17',
  'SHA-256 Verified Builds',
];

/**
 * Scroll-velocity-reactive horizontal marquee strip.
 * Glides continuously and accelerates/skews dramatically with scroll speed.
 */
export function VelocityTicker() {
  const canAnimate = useCanAnimateRich();
  const baseX = useMotionValue(0);
  const { scrollY } = useScroll();
  const scrollVelocity = useVelocity(scrollY);
  const smoothVelocity = useSpring(scrollVelocity, {
    damping: 42,
    stiffness: 320,
  });
  const velocityFactor = useTransform(smoothVelocity, [-1800, 0, 1800], [-4.5, 0, 4.5], {
    clamp: true,
  });
  const skewX = useTransform(smoothVelocity, [-1800, 0, 1800], [-9, 0, 9], {
    clamp: true,
  });
  const directionRef = useRef(-1);

  useAnimationFrame((_, delta) => {
    if (!canAnimate) return;
    const vf = velocityFactor.get();
    if (vf < -0.05) directionRef.current = 1;
    else if (vf > 0.05) directionRef.current = -1;

    const dtSec = Math.min(delta, 50) / 1000;
    let moveBy = directionRef.current * 4.2 * dtSec;
    moveBy += directionRef.current * moveBy * Math.abs(vf);

    let next = baseX.get() + moveBy;
    if (next <= -50) next += 50;
    if (next >= 0) next -= 50;
    baseX.set(next);
  });

  const x = useTransform(baseX, (v) => `${v}%`);

  if (!canAnimate) {
    return (
      <div className="border-y theme-border py-3 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-6 whitespace-nowrap text-xs font-display font-semibold tracking-[0.1em] uppercase theme-text-secondary">
          {TICKER_ITEMS.map((item) => (
            <span key={item} className="inline-flex items-center gap-6">
              <span>{item}</span>
              <span aria-hidden="true" className="theme-accent-text">/</span>
            </span>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      aria-hidden="true"
      className="relative -mx-4 sm:-mx-6 overflow-hidden border-y theme-border py-3 select-none"
      style={{ backgroundColor: 'rgba(var(--accent-rgb), 0.05)' }}
    >
      <motion.div
        className="flex w-max items-center will-change-transform"
        style={{ x, skewX }}
      >
        {[0, 1].map((dup) => (
          <div key={dup} className="flex items-center shrink-0">
            {TICKER_ITEMS.map((item) => (
              <span
                key={`${dup}-${item}`}
                className="inline-flex items-center gap-6 pr-6 font-display text-xs sm:text-sm font-bold tracking-[0.08em] uppercase theme-text-primary whitespace-nowrap"
              >
                <span>{item}</span>
                <span className="theme-accent-text font-mono">/</span>
              </span>
            ))}
          </div>
        ))}
      </motion.div>
    </div>
  );
}

/**
 * Responsive pointer-driven 3D perspective stage with traveling specular glare,
 * echoing the interactive hero helmet feel on landonorris.com without WebGL overhead.
 */
export function TelemetryStage3D({
  children,
  className = '',
  maxTilt = 8,
}: {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
}) {
  const canAnimate = useCanAnimateRich();
  const isFine = useIsFinePointer();
  const ref = useRef<HTMLDivElement | null>(null);

  const rotateXRaw = useMotionValue(0);
  const rotateYRaw = useMotionValue(0);
  const scaleRaw = useMotionValue(1);
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);
  const glareOpacity = useMotionValue(0);

  const rotateX = useSpring(rotateXRaw, { stiffness: 180, damping: 22, mass: 0.55 });
  const rotateY = useSpring(rotateYRaw, { stiffness: 180, damping: 22, mass: 0.55 });
  const scale = useSpring(scaleRaw, { stiffness: 260, damping: 24 });
  const glareBg = useMotionTemplate`radial-gradient(380px circle at ${glareX}% ${glareY}%, rgba(var(--accent-rgb), 0.24), transparent 68%)`;

  if (!canAnimate || !isFine) {
    return <div className={className}>{children}</div>;
  }

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    rotateYRaw.set((px - 0.5) * maxTilt * 2);
    rotateXRaw.set(-(py - 0.5) * maxTilt * 2);
    scaleRaw.set(1.018);
    glareX.set(px * 100);
    glareY.set(py * 100);
    glareOpacity.set(1);
  };

  const handleLeave = () => {
    rotateXRaw.set(0);
    rotateYRaw.set(0);
    scaleRaw.set(1);
    glareOpacity.set(0);
  };

  return (
    <div
      ref={ref}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      className={`relative ${className}`}
      style={{ perspective: '1000px' }}
    >
      <motion.div
        style={{ rotateX, rotateY, scale, transformStyle: 'preserve-3d' }}
        className="relative will-change-transform"
      >
        {children}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-5 rounded-[30px]"
          style={{
            background: glareBg,
            opacity: glareOpacity,
            transition: 'opacity 200ms ease',
          }}
        />
      </motion.div>
    </div>
  );
}

/**
 * Crisp spring-loaded magnetic pull wrapper for primary CTA buttons on desktop hover.
 */
export function MagneticWrap({
  children,
  strength = 0.28,
  className = '',
}: {
  children: ReactNode;
  strength?: number;
  className?: string;
}) {
  const canAnimate = useCanAnimateRich();
  const isFine = useIsFinePointer();
  const ref = useRef<HTMLDivElement | null>(null);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 360, damping: 22, mass: 0.4 });
  const sy = useSpring(y, { stiffness: 360, damping: 22, mass: 0.4 });

  if (!canAnimate || !isFine) {
    return <div className={`inline-flex ${className}`}>{children}</div>;
  }

  return (
    <motion.div
      ref={ref}
      style={{ x: sx, y: sy }}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        const dx = (e.clientX - (r.left + r.width / 2)) * strength;
        const dy = (e.clientY - (r.top + r.height / 2)) * strength;
        x.set(Math.max(-12, Math.min(12, dx)));
        y.set(Math.max(-8, Math.min(8, dy)));
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
      className={`inline-flex will-change-transform ${className}`}
    >
      {children}
    </motion.div>
  );
}
