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

/** Smooth, zero-bounce deceleration curve for seamless editorial choreography. */
export const AERO_EASE = [0.22, 1, 0.36, 1] as const;

export const AERO_SPRING = {
  type: 'spring' as const,
  stiffness: 290,
  damping: 30,
  mass: 0.72,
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
    stiffness: 180,
    damping: 30,
    mass: 0.35,
    restDelta: 0.0005,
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
 * Smooth non-blocking diagonal launch curtain (~0.98s total).
 * Draws a crisp contour line with a quick "00 → 100" count, then sweeps cleanly upward.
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
    const countDuration = 380;
    let raf = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / countDuration);
      setPct(Math.round((1 - Math.pow(1 - t, 3)) * 100));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    const doneTimer = window.setTimeout(() => setDone(true), 1100);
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
      {/* Subtle fading backdrop veil */}
      <motion.div
        initial={{ opacity: 0.45 }}
        animate={{ opacity: 0 }}
        transition={{ duration: 0.65, delay: 0.36, ease: AERO_EASE }}
        className="absolute inset-0"
        style={{ backgroundColor: 'var(--app-canvas)' }}
      />
      {/* Sweeping diagonal shutter */}
      <motion.div
        initial={{ y: '0%', opacity: 1 }}
        animate={{ y: '-114%', opacity: 0.98 }}
        transition={{ duration: 0.64, delay: 0.36, ease: AERO_EASE }}
        className="absolute inset-0 flex flex-col items-center justify-center gap-4 will-change-transform"
        style={{
          backgroundColor: 'var(--app-canvas)',
          clipPath: 'polygon(0 0, 100% 0, 100% 90%, 0 100%)',
          borderBottom: '1.5px solid var(--accent-color)',
          boxShadow: '0 18px 48px rgba(var(--accent-rgb), 0.18)',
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
  const yShiftRaw = useTransform(scrollYProgress, [0, 0.55], [0, -90]);
  const yShift = useSpring(yShiftRaw, { stiffness: 120, damping: 28, mass: 0.4 });
  const yShiftDeepRaw = useTransform(scrollYProgress, [0, 0.55], [0, -42]);
  const yShiftDeep = useSpring(yShiftDeepRaw, { stiffness: 110, damping: 26, mass: 0.45 });

  if (!canAnimate) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -inset-x-6 -top-10 bottom-0 -z-10 overflow-hidden"
    >
      <motion.div style={{ y: yShiftDeep }} className="absolute inset-0 will-change-transform">
        <svg
          viewBox="0 0 1200 320"
          preserveAspectRatio="none"
          className="w-full h-full opacity-55"
          fill="none"
        >
          <path
            d="M-20 215 C260 185, 420 10, 740 85 C980 140, 1090 15, 1230 35"
            stroke="rgba(var(--accent-rgb), 0.12)"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
      </motion.div>
      <motion.div style={{ y: yShift }} className="absolute inset-0 will-change-transform">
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
    </div>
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
 * Monumental dual-line scroll-parallax hero title — crisp solid display line
 * paired with outlined electric-stroke second line that drifts gently on scroll.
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
  const xLine1Raw = useTransform(scrollY, [0, 620], [0, isCompact ? -12 : -36]);
  const xLine2Raw = useTransform(scrollY, [0, 620], [0, isCompact ? 14 : 42]);
  const xLine1 = useSpring(xLine1Raw, { stiffness: 115, damping: 28, mass: 0.4 });
  const xLine2 = useSpring(xLine2Raw, { stiffness: 115, damping: 28, mass: 0.4 });

  return (
    <h1 className="font-display font-extrabold tracking-[-0.045em] leading-[0.9] uppercase select-none">
      <KineticLineReveal delay={0.36}>
        <motion.span
          style={canAnimate ? { x: xLine1 } : undefined}
          className="block text-[clamp(3.1rem,9.2vw,7.4rem)] text-white will-change-transform"
        >
          IV300
        </motion.span>
      </KineticLineReveal>
      <KineticLineReveal delay={0.46}>
        <motion.span
          style={canAnimate ? { x: xLine2 } : undefined}
          className="block text-[clamp(2.6rem,7.8vw,6.2rem)] hero-stroke-text will-change-transform"
        >
          Cinema
        </motion.span>
      </KineticLineReveal>
      <KineticLineReveal delay={0.56}>
        <span className="block text-[clamp(2.6rem,7.8vw,6.2rem)] text-white">
          Engine<span className="theme-accent-text">.</span>
        </span>
      </KineticLineReveal>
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
      initial={{ opacity: 0, y: 28, scale: 0.99 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.72, delay, ease: AERO_EASE }}
      className={`will-change-transform ${className}`}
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
    stiffness: 110,
    damping: 26,
    mass: 0.4,
    restDelta: 0.0005,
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
  const xRaw = useTransform(scrollYProgress, [0, 1], [8, -32]);
  const xSmooth = useSpring(xRaw, { stiffness: 115, damping: 28, mass: 0.35 });
  const x = useTransform(xSmooth, (v) => `${v}%`);
  const skewXRaw = useTransform(scrollYProgress, [0, 0.5, 1], [-2.5, 0, 2.5]);
  const skewX = useSpring(skewXRaw, { stiffness: 120, damping: 28, mass: 0.35 });

  if (!canAnimate) return null;

  return (
    <div
      ref={ref}
      aria-hidden="true"
      className="relative w-full overflow-hidden py-3 select-none border-y theme-border"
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
    damping: 52,
    stiffness: 240,
  });
  const velocityFactor = useTransform(smoothVelocity, [-1800, 0, 1800], [-3.8, 0, 3.8], {
    clamp: true,
  });
  const skewX = useTransform(smoothVelocity, [-1800, 0, 1800], [-5.5, 0, 5.5], {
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
      className="relative w-full overflow-hidden border-y theme-border py-3 select-none"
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

  const rotateX = useSpring(rotateXRaw, { stiffness: 140, damping: 24, mass: 0.7 });
  const rotateY = useSpring(rotateYRaw, { stiffness: 140, damping: 24, mass: 0.7 });
  const scale = useSpring(scaleRaw, { stiffness: 220, damping: 26, mass: 0.6 });
  const glareBg = useMotionTemplate`radial-gradient(420px circle at ${glareX}% ${glareY}%, rgba(var(--accent-rgb), 0.16), transparent 68%)`;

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
    scaleRaw.set(1.012);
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
      style={{ perspective: '1100px' }}
    >
      <motion.div
        style={{ rotateX, rotateY, scale, transformStyle: 'preserve-3d' }}
        className="relative will-change-transform"
      >
        {children}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit]"
          style={{
            background: glareBg,
            opacity: glareOpacity,
            transition: 'opacity 320ms cubic-bezier(0.22, 1, 0.36, 1)',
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
  const sx = useSpring(x, { stiffness: 280, damping: 26, mass: 0.5 });
  const sy = useSpring(y, { stiffness: 280, damping: 26, mass: 0.5 });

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
