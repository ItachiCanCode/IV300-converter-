import { memo } from 'react';
import { useThemePerf } from '../context/ThemePerfContext';

/**
 * Calm, steady full-viewport ambient backdrop with zero scroll parallax or swirling motion.
 * Adapts cleanly to Cinema Slate (piano black + static silk ribbon), Liquid Glass (deep aurora glow),
 * Dark (low-glare obsidian or pure OLED black), and Light (soft daylight tint).
 */
export const CrystalBackdrop = memo(function CrystalBackdrop() {
  const { theme, configs } = useThemePerf();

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
        <div
          className="absolute"
          style={{
            top: '-12%',
            left: '-8%',
            width: '58vw',
            height: '58vw',
            maxWidth: '720px',
            maxHeight: '720px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(56, 189, 248, 0.38) 0%, rgba(99, 102, 241, 0.18) 48%, rgba(0,0,0,0) 72%)',
          }}
        />
        <div
          className="absolute"
          style={{
            top: '22%',
            right: '-10%',
            width: '54vw',
            height: '54vw',
            maxWidth: '680px',
            maxHeight: '680px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(168, 85, 247, 0.32) 0%, rgba(236, 72, 153, 0.16) 48%, rgba(0,0,0,0) 72%)',
          }}
        />
        <div
          className="absolute"
          style={{
            bottom: '-16%',
            left: '24%',
            width: '52vw',
            height: '52vw',
            maxWidth: '640px',
            maxHeight: '640px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(45, 212, 191, 0.28) 0%, rgba(59, 130, 246, 0.14) 50%, rgba(0,0,0,0) 74%)',
          }}
        />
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
        {!oled && (
          <>
            <div
              className="absolute"
              style={{
                top: '-10%',
                right: '8%',
                width: '54vw',
                height: '54vw',
                maxWidth: '680px',
                maxHeight: '680px',
                borderRadius: '9999px',
                background:
                  'radial-gradient(circle, rgba(var(--accent-rgb), 0.11) 0%, rgba(30, 41, 59, 0.08) 48%, rgba(0,0,0,0) 74%)',
              }}
            />
            <div
              className="absolute"
              style={{
                bottom: '-14%',
                left: '-6%',
                width: '48vw',
                height: '48vw',
                maxWidth: '620px',
                maxHeight: '620px',
                borderRadius: '9999px',
                background:
                  'radial-gradient(circle, rgba(var(--accent-rgb), 0.08) 0%, rgba(15, 23, 42, 0.1) 52%, rgba(0,0,0,0) 74%)',
              }}
            />
          </>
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
        <div
          className="absolute"
          style={{
            top: '-14%',
            left: '-6%',
            width: '56vw',
            height: '56vw',
            maxWidth: '720px',
            maxHeight: '720px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(var(--accent-rgb), 0.12) 0%, rgba(186, 230, 253, 0.16) 48%, rgba(255,255,255,0) 74%)',
          }}
        />
        <div
          className="absolute"
          style={{
            bottom: '-18%',
            right: '-8%',
            width: '54vw',
            height: '54vw',
            maxWidth: '680px',
            maxHeight: '680px',
            borderRadius: '9999px',
            background:
              'radial-gradient(circle, rgba(254, 215, 170, calc(0.18 + var(--daylight-warmth) * 0.18)) 0%, rgba(224, 231, 255, 0.15) 50%, rgba(255,255,255,0) 74%)',
          }}
        />
      </div>
    );
  }

  // DEFAULT THEME: CINEMA SLATE (Pure Piano Black + Static Silk Waves)
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#000000]"
    >
      <svg
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        shapeRendering="geometricPrecision"
        className="w-full h-full"
        style={{
          opacity: 'calc(0.28 + var(--xmb-wave-intensity) * 0.45)',
        }}
      >
        <defs>
          <radialGradient id="crysGlowTop" cx="72%" cy="22%" r="55%">
            <stop offset="0%" stopColor="rgba(var(--accent-rgb), 0.18)" />
            <stop offset="48%" stopColor="rgba(var(--accent-rgb), 0.05)" />
            <stop offset="100%" stopColor="rgba(0,0,0,0)" />
          </radialGradient>
          <linearGradient id="xmbRibbon1" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.01)" />
            <stop offset="30%" stopColor="rgba(var(--accent-rgb), 0.12)" />
            <stop offset="65%" stopColor="rgba(255,255,255,0.14)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0.02)" />
          </linearGradient>
        </defs>

        <rect width="1600" height="900" fill="url(#crysGlowTop)" />
        <path
          d="M-120,410 C280,245 640,510 1080,310 C1280,220 1460,275 1720,235 L1720,320 C1450,350 1270,310 1050,405 C620,585 270,340 -120,475 Z"
          fill="url(#xmbRibbon1)"
        />
        <path
          d="M-120,408 C280,255 640,492 1080,310 C1280,226 1460,276 1720,238"
          fill="none"
          stroke="rgba(255,255,255,0.2)"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
});
