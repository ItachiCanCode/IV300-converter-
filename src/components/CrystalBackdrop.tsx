import { memo } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { useThemePerf } from '../context/ThemePerfContext';

/**
 * Universal GPU-accelerated full-viewport animated ambient background.
 * Uses strictly GPU-composited properties (transform: translate3d/scale, opacity)
 * on a fixed pointer-events-none layer behind all UI content.
 * Adapts to Sony (XMB flowing ribbons), Apple (vibrant aurora orbs),
 * Dark (deep low-glare nebula or pure OLED black + accent particles),
 * and Light (airy sunlit gradient mesh), while respecting Low/Medium/High/Extreme presets.
 */
export const CrystalBackdrop = memo(function CrystalBackdrop() {
  const { theme, configs, presetSpec } = useThemePerf();
  const isStatic = !presetSpec.animateBackground;
  const orbCount = presetSpec.bgOrbCount;
  const { scrollYProgress } = useScroll();
  const parallaxFar = useTransform(scrollYProgress, [0, 1], [0, -72]);
  const parallaxNear = useTransform(scrollYProgress, [0, 1], [0, -140]);
  const waveScale = useTransform(scrollYProgress, [0, 0.6, 1], [1, 1.06, 1.1]);

  if (theme === 'apple') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        style={{
          background:
            'radial-gradient(circle at 18% 18%, #172554 0%, #091128 45%, #050814 100%)',
        }}
      >
        {/* Multi-layered liquid aurora light orbs that shine vividly through Apple Liquid Glass */}
        <motion.div
          className="absolute inset-0 will-change-transform"
          style={isStatic ? undefined : { y: parallaxFar, scale: waveScale }}
        >
        <div
          className={isStatic ? 'absolute' : 'absolute ambient-orb-a'}
          style={{
            top: '-12%',
            left: '-8%',
            width: '58vw',
            height: '58vw',
            maxWidth: '720px',
            maxHeight: '720px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(56, 189, 248, 0.52) 0%, rgba(99, 102, 241, 0.26) 48%, rgba(0,0,0,0) 72%)',
          }}
        />
        <div
          className={isStatic ? 'absolute' : 'absolute ambient-orb-b'}
          style={{
            top: '22%',
            right: '-10%',
            width: '54vw',
            height: '54vw',
            maxWidth: '680px',
            maxHeight: '680px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(168, 85, 247, 0.46) 0%, rgba(236, 72, 153, 0.24) 48%, rgba(0,0,0,0) 72%)',
          }}
        />
        {(orbCount >= 3 || isStatic) && (
          <div
            className={isStatic ? 'absolute' : 'absolute ambient-orb-c'}
            style={{
              bottom: '-16%',
              left: '24%',
              width: '52vw',
              height: '52vw',
              maxWidth: '640px',
              maxHeight: '640px',
              borderRadius: '9999px',
              background:
                'radial-gradient(circle, rgba(45, 212, 191, 0.42) 0%, rgba(59, 130, 246, 0.22) 50%, rgba(0,0,0,0) 74%)',
            }}
          />
        )}
        {orbCount >= 5 && (
          <div
            className="absolute ambient-orb-a"
            style={{
              top: '48%',
              left: '10%',
              width: '34vw',
              height: '34vw',
              maxWidth: '420px',
              maxHeight: '420px',
              borderRadius: '9999px',
              animationDelay: '-6s',
              background:
                'radial-gradient(circle, rgba(251, 146, 60, 0.28) 0%, rgba(244, 63, 94, 0.14) 55%, rgba(0,0,0,0) 75%)',
            }}
          />
        )}
        </motion.div>
      </div>
    );
  }

  if (theme === 'dark') {
    const oled = configs.dark.oledPureBlack;
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        style={{ backgroundColor: 'var(--dark-canvas-bg)' }}
      >
        {!oled ? (
          <motion.div
            className="absolute inset-0 will-change-transform"
            style={isStatic ? undefined : { y: parallaxFar }}
          >
            <div
              className={isStatic ? 'absolute' : 'absolute ambient-orb-a'}
              style={{
                top: '-10%',
                right: '8%',
                width: '54vw',
                height: '54vw',
                maxWidth: '680px',
                maxHeight: '680px',
                borderRadius: '9999px',
                background:
                  'radial-gradient(circle, rgba(var(--accent-rgb), 0.14) 0%, rgba(30, 41, 59, 0.12) 48%, rgba(0,0,0,0) 74%)',
              }}
            />
            <div
              className={isStatic ? 'absolute' : 'absolute ambient-orb-b'}
              style={{
                bottom: '-14%',
                left: '-6%',
                width: '48vw',
                height: '48vw',
                maxWidth: '620px',
                maxHeight: '620px',
                borderRadius: '9999px',
                background:
                  'radial-gradient(circle, rgba(var(--accent-rgb), 0.10) 0%, rgba(15, 23, 42, 0.14) 52%, rgba(0,0,0,0) 74%)',
              }}
            />
          </motion.div>
        ) : (
          /* Pure OLED Black (#000000) with minimal floating accent micro-particles */
          <svg
            viewBox="0 0 1600 900"
            preserveAspectRatio="xMidYMid slice"
            className="w-full h-full"
          >
            {[
              [240, 210, 2.2],
              [560, 140, 1.8],
              [920, 260, 2.4],
              [1280, 180, 2.0],
              [420, 620, 2.2],
              [1120, 690, 2.0],
              [1420, 470, 1.8],
            ]
              .slice(0, isStatic ? 3 : orbCount + 2)
              .map(([cx, cy, r], i) => (
                <circle
                  key={i}
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill="rgba(var(--accent-rgb), 0.55)"
                  className={isStatic ? undefined : 'xmb-crystal-twinkle'}
                  style={{ animationDelay: `${i * 0.85}s` }}
                />
              ))}
          </svg>
        )}
      </div>
    );
  }

  if (theme === 'light') {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
        style={{ backgroundColor: 'var(--light-canvas-bg)' }}
      >
      <motion.div
        className="absolute inset-0 will-change-transform"
        style={isStatic ? undefined : { y: parallaxFar }}
      >
        <div
          className={isStatic ? 'absolute' : 'absolute ambient-orb-a'}
          style={{
            top: '-14%',
            left: '-6%',
            width: '56vw',
            height: '56vw',
            maxWidth: '720px',
            maxHeight: '720px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(var(--accent-rgb), 0.16) 0%, rgba(186, 230, 253, 0.22) 48%, rgba(255,255,255,0) 74%)',
          }}
        />
        <div
          className={isStatic ? 'absolute' : 'absolute ambient-orb-b'}
          style={{
            bottom: '-18%',
            right: '-8%',
            width: '54vw',
            height: '54vw',
            maxWidth: '680px',
            maxHeight: '680px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(254, 215, 170, calc(0.24 + var(--daylight-warmth) * 0.24)) 0%, rgba(224, 231, 255, 0.2) 50%, rgba(255,255,255,0) 74%)',
          }}
        />
        {orbCount >= 4 && (
          <div
            className="absolute ambient-orb-c"
            style={{
              top: '36%',
              left: '44%',
              width: '36vw',
              height: '36vw',
              maxWidth: '460px',
              maxHeight: '460px',
              borderRadius: '9999px',
              background:
                'radial-gradient(circle, rgba(var(--accent-rgb), 0.11) 0%, rgba(255,255,255,0) 72%)',
            }}
          />
        )}
      </motion.div>
      </div>
    );
  }

  // DEFAULT THEME: SONY (Pure Piano Black + Animated PS3 XMB Flowing Silk Waves + Accent Glow)
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#000000]"
    >
      <motion.svg
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        shapeRendering="geometricPrecision"
        className="w-full h-full will-change-transform"
        style={{
          opacity: 'calc(0.35 + var(--xmb-wave-intensity) * 0.65)',
          y: isStatic ? 0 : parallaxFar,
          scale: isStatic ? 1 : waveScale,
        }}
      >
        <defs>
          <radialGradient id="crysGlowTop" cx="72%" cy="22%" r="55%">
            <stop offset="0%" stopColor="rgba(var(--accent-rgb), 0.24)" />
            <stop offset="48%" stopColor="rgba(var(--accent-rgb), 0.06)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
          <radialGradient id="crysGlowLow" cx="24%" cy="76%" r="50%">
            <stop offset="0%" stopColor="rgba(220,230,242,0.10)" />
            <stop offset="50%" stopColor="rgba(var(--accent-rgb), 0.04)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
          <linearGradient id="xmbRibbon1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.01)" />
            <stop offset="30%" stopColor="rgba(var(--accent-rgb), 0.18)" />
            <stop offset="65%" stopColor="rgba(255,255,255,0.22)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.03)" />
          </linearGradient>
          <linearGradient id="xmbRibbon2" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.02)" />
            <stop offset="44%" stopColor="rgba(255,255,255,0.09)" />
            <stop offset="78%" stopColor="rgba(var(--accent-rgb), 0.24)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.02)" />
          </linearGradient>
        </defs>

        <rect width="1600" height="900" fill="url(#crysGlowTop)" />
        <rect width="1600" height="900" fill="url(#crysGlowLow)" />

        <g className={isStatic ? undefined : 'xmb-ribbon-flow'}>
          <path
            d="M-120,410 C280,245 640,510 1080,310 C1280,220 1460,275 1720,235 L1720,320 C1450,350 1270,310 1050,405 C620,585 270,340 -120,475 Z"
            fill="url(#xmbRibbon1)"
          />
          <path
            d="M-120,408 C280,255 640,492 1080,310 C1280,226 1460,276 1720,238"
            fill="none"
            stroke="rgba(255,255,255,0.32)"
            strokeWidth="1.2"
          />
        </g>

        <motion.g
          className={isStatic ? undefined : 'xmb-ribbon-flow-alt'}
          style={isStatic ? undefined : { y: parallaxNear }}
        >
          <path
            d="M-120,445 C320,315 710,485 1130,335 C1320,268 1490,310 1720,285 L1720,314 C1485,338 1310,305 1110,378 C700,530 320,370 -120,468 Z"
            fill="url(#xmbRibbon2)"
          />
          <path
            d="M-120,465 C350,340 740,490 1160,360 C1340,305 1500,335 1720,312"
            fill="none"
            stroke="rgba(var(--accent-rgb), 0.26)"
            strokeWidth="1"
          />
        </motion.g>

        {!isStatic &&
          [
            [220, 290, 9, 0.35],
            [490, 190, 12, 0.45],
            [740, 355, 8, 0.4],
            [1160, 210, 12, 0.45],
            [1390, 255, 11, 0.5],
            [940, 520, 10, 0.35],
            [1440, 590, 13, 0.48],
          ]
            .slice(0, orbCount + 2)
            .map(([cx, cy, r, op], i) => (
              <path
                key={i}
                d={`M${cx},${cy - r} L${cx + r * 0.22},${cy - r * 0.22} L${cx + r},${cy} L${cx + r * 0.22},${cy + r * 0.22} L${cx},${cy + r} L${cx - r * 0.22},${cy + r * 0.22} L${cx - r},${cy} L${cx - r * 0.22},${cy - r * 0.22} Z`}
                fill={`rgba(255,255,255,${op})`}
                className="xmb-crystal-twinkle"
                style={{ animationDelay: `${i * 0.9}s` }}
              />
            ))}
      </motion.svg>
    </div>
  );
});
