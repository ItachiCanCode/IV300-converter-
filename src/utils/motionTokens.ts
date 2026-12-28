/**
 * Centralized 60/120fps motion token system.
 * Strictly GPU-composited (transform / opacity / filter) with instant reduced-motion fallbacks.
 */

export const MOTION_DURATION = {
  instant: 0,
  micro: 0.14,
  quick: 0.18,
  standard: 0.24,
  panel: 0.3,
  sheet: 0.36,
} as const;

export const MOTION_EASE = {
  settle: [0.16, 1, 0.3, 1] as const,
  aero: [0.22, 1, 0.36, 1] as const,
  exit: [0.4, 0, 1, 1] as const,
} as const;

export const MOTION_SPRING = {
  /** Tactile micro-controls, tabs, segmented thumbs */
  snappy: { type: 'spring' as const, stiffness: 520, damping: 40, mass: 0.7 },
  /** Panels, inspector drawers, split-pane snaps */
  panel: { type: 'spring' as const, stiffness: 360, damping: 34, mass: 0.85 },
  /** Command palette, modals, morphing numeric readouts */
  digit: { type: 'spring' as const, stiffness: 420, damping: 36, mass: 0.65 },
  /** Calm sheet reveal */
  sheet: { type: 'spring' as const, stiffness: 310, damping: 32, mass: 0.95 },
} as const;

export const LIST_STAGGER = {
  hidden: { opacity: 0 },
  visible: (reduced: boolean) => ({
    opacity: 1,
    transition: reduced ? { duration: 0 } : { staggerChildren: 0.032, delayChildren: 0.02 },
  }),
} as const;

export const LIST_ITEM = {
  hidden: (reduced: boolean) => (reduced ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }),
  visible: (reduced: boolean) => ({
    opacity: 1,
    y: 0,
    transition: reduced ? { duration: 0 } : { duration: MOTION_DURATION.quick, ease: MOTION_EASE.settle },
  }),
} as const;

export const INSTANT_TRANSITION = { duration: 0 } as const;

export function pickTransition<T extends object>(reduced: boolean, active: T) {
  return reduced ? INSTANT_TRANSITION : active;
}
