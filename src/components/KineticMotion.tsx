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
  damping: 30,
  mass: 0.7,
};

function useCanAnimateRich(): boolean {
  const { presetSpec } = useThemePerf();
  const prefersReduced = useReducedMotion();
  return Boolean(presetSpec.enableMicroAnimations && !prefersReduced);
}

function useIsFinePointer(): boolean {
  const [fine, setFine] = useState(false);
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
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });

  if (!canAnimate) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] overflow-hidden"
    >
      <motion.div
        className="h-full origin-left will-change-transform"
        style={{
          scaleX,
          background:
            'linear-gradient(90deg, rgba(var(--accent-rgb), 0.35) 0%, var(--accent-color) 85%, #ffffff 100%)',
        }}
      />
    </div>
  );
}

/**
 * Fluid organic liquid spotlight that trails the desktop cursor with zero React re-renders.
 * Evokes the organic blob distortion feel of landonorris.com using strictly GPU transforms.
 */
export function LiquidCursorField() {
  const canAnimate = useCanAnimateRich();
  const isFine = useIsFinePointer();
  const rawX = useMotionValue(-400);
  const rawY = useMotionValue(-400);
  const visible = useMotionValue(0);

  const smoothX = useSpring(rawX, { stiffness: 120, damping: 24, mass: 0.6 });
  const smoothY = useSpring(rawY, { stiffness: 120, damping: 24, mass: 0.6 });
  const smoothOpacity = useSpring(visible, { stiffness: 180, damping: 28 });

  useEffect(() => {
    if (!canAnimate || !isFine) return;
    const onMove = (e: PointerEvent) => {
      rawX.set(e.clientX);
      rawY.set(e.clientY);
      visible.set(1);
    };
    const onLeave = () => visible.set(0);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    return () => {
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, [canAnimate, isFine, rawX, rawY, visible]);

  if (!canAnimate || !isFine) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      <motion.div
        className="liquid-blob-cursor absolute left-0 top-0 -ml-[210px] -mt-[210px] h-[420px] w-[420px] will-change-transform"
        style={{
          x: smoothX,
          y: smoothY,
          opacity: smoothOpacity,
          background:
            'radial-gradient(circle, rgba(var(--accent-rgb), 0.16) 0%, rgba(var(--accent-rgb), 0.05) 42%, transparent 72%)',
        }}
      />
    </div>
  );
}

/**
 * Fast, non-blocking diagonal split-wipe arrival curtain (~550ms).
 * Never traps pointer events or blocks content access.
 */
export function LaunchCurtain() {
  const canAnimate = useCanAnimateRich();
  const [done, setDone] = useState(!canAnimate);

  useEffect(() => {
    if (!canAnimate) {
      setDone(true);
      return;
    }
    const timer = window.setTimeout(() => setDone(true), 760);
    return () => window.clearTimeout(timer);
  }, [canAnimate]);

  if (!canAnimate || done) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden"
    >
      <motion.div
        initial={{ y: '0%' }}
        animate={{ y: '-105%' }}
        transition={{ duration: 0.56, delay: 0.14, ease: AERO_EASE }}
        className="absolute inset-0 flex items-center justify-center"
        style={{
          backgroundColor: 'var(--app-canvas)',
          borderBottom: '2px solid var(--accent-color)',
          clipPath: 'polygon(0 0, 100% 0, 100% 94%, 0 100%)',
        }}
      >
        <svg
          width="180"
          height="36"
          viewBox="0 0 180 36"
          fill="none"
          className="overflow-visible"
        >
          <motion.path
            d="M4 26 C36 26, 48 6, 86 14 C118 20, 134 6, 176 8"
            stroke="var(--accent-color)"
            strokeWidth="2"
            strokeLinecap="round"
            initial={{ pathLength: 0, opacity: 0.4 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.34, ease: AERO_EASE }}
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
        initial={{ y: '108%', opacity: 0.001, skewY: 2.2 }}
        animate={{ y: '0%', opacity: 1, skewY: 0 }}
        transition={{ duration: 0.62, delay, ease: AERO_EASE }}
        className="will-change-transform"
      >
        {children}
      </motion.div>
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
      initial={{
        opacity: 0,
        y: 26,
        clipPath: 'polygon(0 6%, 100% 0, 100% 100%, 0 100%)',
      }}
      whileInView={{
        opacity: 1,
        y: 0,
        clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 100%)',
      }}
      viewport={{ once: true, amount: 'some' }}
      transition={{ duration: 0.6, delay, ease: AERO_EASE }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Scroll-linked aerodynamic contour line that draws itself across the viewport
 * as you scroll past, inspired by the dynamic vector track lines on landonorris.com.
 */
export function ContourTrackDivider({ variant = 'a' }: { variant?: 'a' | 'b' | 'c' }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const canAnimate = useCanAnimateRich();
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ['start 92%', 'end 35%'],
  });
  const pathLength = useSpring(scrollYProgress, {
    stiffness: 160,
    damping: 26,
    restDelta: 0.001,
  });

  const d =
    variant === 'a'
      ? 'M0 24 C220 24, 280 6, 520 12 C760 18, 860 30, 1200 10'
      : variant === 'b'
      ? 'M0 10 C190 28, 360 4, 620 20 C880 34, 980 8, 1200 18'
      : 'M0 20 C260 6, 480 30, 740 14 C960 2, 1060 22, 1200 14';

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
    <div ref={ref} aria-hidden="true" className="relative w-full py-1 overflow-hidden">
      <svg
        viewBox="0 0 1200 34"
        preserveAspectRatio="none"
        className="w-full h-6 sm:h-7 overflow-visible"
        fill="none"
      >
        <path
          d={d}
          stroke="var(--app-border)"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
        />
        <motion.path
          d={d}
          stroke="var(--accent-color)"
          strokeWidth="1.6"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          style={{ pathLength }}
        />
      </svg>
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
 * Accelerates and subtly skews with scroll speed (landonorris.com kinetic cadence).
 */
export function VelocityTicker() {
  const canAnimate = useCanAnimateRich();
  const baseX = useMotionValue(0);
  const { scrollY } = useScroll();
  const scrollVelocity = useVelocity(scrollY);
  const smoothVelocity = useSpring(scrollVelocity, {
    damping: 48,
    stiffness: 340,
  });
  const velocityFactor = useTransform(smoothVelocity, [-2000, 0, 2000], [-3.2, 0, 3.2], {
    clamp: true,
  });
  const skewX = useTransform(smoothVelocity, [-2000, 0, 2000], [-6, 0, 6], {
    clamp: true,
  });
  const directionRef = useRef(-1);

  useAnimationFrame((_, delta) => {
    if (!canAnimate) return;
    const vf = velocityFactor.get();
    if (vf < -0.05) directionRef.current = 1;
    else if (vf > 0.05) directionRef.current = -1;

    const dtSec = Math.min(delta, 50) / 1000;
    let moveBy = directionRef.current * 2.4 * dtSec; // % per second base glide
    moveBy += directionRef.current * moveBy * Math.abs(vf);

    let next = baseX.get() + moveBy;
    if (next <= -50) next += 50;
    if (next >= 0) next -= 50;
    baseX.set(next);
  });

  const x = useTransform(baseX, (v) => `${v}%`);

  if (!canAnimate) {
    return (
      <div className="border-y theme-border py-2.5 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-6 whitespace-nowrap text-[10px] tracking-[0.16em] uppercase theme-text-secondary">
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
      className="relative overflow-hidden border-y theme-border py-2.5 select-none"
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
                className="inline-flex items-center gap-5 pr-5 text-[10px] sm:text-[11px] font-mono tracking-[0.14em] uppercase theme-text-secondary whitespace-nowrap"
              >
                <span>{item}</span>
                <span className="theme-accent-text opacity-80">/</span>
              </span>
            ))}
          </div>
        ))}
      </motion.div>
    </div>
  );
}

/**
 * Subtle pointer-driven 3D perspective stage with traveling specular glare,
 * echoing the interactive centerpiece feel of landonorris.com without WebGL overhead.
 */
export function TelemetryStage3D({
  children,
  className = '',
  maxTilt = 4.5,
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
  const glareX = useMotionValue(50);
  const glareY = useMotionValue(50);
  const glareOpacity = useMotionValue(0);

  const rotateX = useSpring(rotateXRaw, { stiffness: 180, damping: 24, mass: 0.6 });
  const rotateY = useSpring(rotateYRaw, { stiffness: 180, damping: 24, mass: 0.6 });
  const glareBg = useMotionTemplate`radial-gradient(360px circle at ${glareX}% ${glareY}%, rgba(var(--accent-rgb), 0.14), transparent 70%)`;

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
    glareX.set(px * 100);
    glareY.set(py * 100);
    glareOpacity.set(1);
  };

  const handleLeave = () => {
    rotateXRaw.set(0);
    rotateYRaw.set(0);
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
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        className="relative will-change-transform"
      >
        {children}
        <motion.div
          aria-hidden="true"
          className="pointer-events-none absolute -inset-4 rounded-[28px]"
          style={{
            background: glareBg,
            opacity: glareOpacity,
            transition: 'opacity 220ms ease',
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
  strength = 0.22,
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
  const sx = useSpring(x, { stiffness: 380, damping: 24, mass: 0.45 });
  const sy = useSpring(y, { stiffness: 380, damping: 24, mass: 0.45 });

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
        x.set(Math.max(-9, Math.min(9, dx)));
        y.set(Math.max(-6, Math.min(6, dy)));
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
