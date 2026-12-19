import { useCallback, useEffect, useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';

interface SmoothQualitySliderProps {
  min: number;
  max: number;
  value: number;
  onChange: (next: number) => void;
  ariaLabel?: string;
}

const TICKS = [14, 18, 20, 24, 28, 30];

export function SmoothQualitySlider({
  min,
  max,
  value,
  onChange,
  ariaLabel = 'Constant Quality (CQ / CRF)',
}: SmoothQualitySliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const latestValueRef = useRef(value);
  latestValueRef.current = value;
  const [isDragging, setIsDragging] = useState(false);

  const clampRatio = (r: number) => Math.min(1, Math.max(0, r));
  const valueToRatio = useCallback(
    (v: number) => clampRatio((v - min) / Math.max(1, max - min)),
    [min, max]
  );

  const targetRatio = useMotionValue(valueToRatio(value));
  const smoothRatio = useSpring(targetRatio, {
    stiffness: isDragging ? 900 : 340,
    damping: isDragging ? 48 : 30,
    mass: isDragging ? 0.25 : 0.55,
  });

  const fillWidth = useTransform(smoothRatio, (r) => `${(r * 100).toFixed(3)}%`);
  const thumbLeft = useTransform(smoothRatio, (r) => `${(r * 100).toFixed(3)}%`);

  // Sync external updates (Reset button, keyboard steps) smoothly via spring
  useEffect(() => {
    if (!isDragging) {
      targetRatio.set(valueToRatio(value));
    }
  }, [value, isDragging, valueToRatio, targetRatio]);

  const updateFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const r = clampRatio((clientX - rect.left) / Math.max(1, rect.width));
      targetRatio.set(r);
      const nextInt = Math.round(min + r * Math.max(1, max - min));
      if (nextInt !== latestValueRef.current) {
        latestValueRef.current = nextInt;
        onChange(nextInt);
      }
    },
    [min, max, onChange, targetRatio]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    updateFromClientX(e.clientX);
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was already released
    }
    setIsDragging(false);
    // Ease gently to crisp integer CQ notch using latest dragged value
    targetRatio.set(valueToRatio(latestValueRef.current));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let next = value;
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      next = Math.min(max, value + 1);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      next = Math.max(min, value - 1);
    } else if (e.key === 'Home') {
      next = min;
    } else if (e.key === 'End') {
      next = max;
    } else {
      return;
    }
    e.preventDefault();
    onChange(next);
  };

  return (
    <div className="space-y-2 select-none">
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={ariaLabel}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onKeyDown={handleKeyDown}
        className="group relative h-8 flex items-center cursor-pointer touch-none focus-visible:outline focus-visible:outline-1 rounded-[1px]"
      >
        {/* Recessed Track Groove */}
        <div
          className="relative w-full h-[3px] overflow-visible rounded-full"
          style={{ backgroundColor: 'var(--app-border)' }}
        >
          {/* Flowing Luminous Accent Fill */}
          <motion.div
            style={{
              width: fillWidth,
              backgroundColor: 'var(--accent-color)',
              boxShadow: '0 0 10px rgba(var(--accent-rgb), 0.5)',
            }}
            className="absolute inset-y-0 left-0 rounded-full"
          />
        </div>

        {/* Machined Brushed-Chrome Fader Dial */}
        <motion.div
          style={{ left: thumbLeft }}
          className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center"
        >
          {/* Ambient radial aura when dragging or hovered */}
          <span
            className={`absolute w-8 h-8 rounded-full transition-opacity duration-200 blur-[6px] ${
              isDragging ? 'opacity-100 scale-110' : 'opacity-0 group-hover:opacity-75'
            }`}
            style={{ backgroundColor: 'rgba(var(--accent-rgb), 0.3)' }}
          />
          <span
            className="relative w-3.5 h-5 rounded-[2px] border transition-colors duration-150 flex items-center justify-center"
            style={{
              backgroundColor: 'var(--app-surface)',
              borderColor: isDragging ? 'var(--accent-color)' : 'var(--app-text-primary)',
              boxShadow: isDragging
                ? '0 0 14px rgba(var(--accent-rgb), 0.65)'
                : '0 2px 6px rgba(0, 0, 0, 0.35)',
            }}
          >
            <span
              className="w-[1.5px] h-2.5 rounded-full"
              style={{ backgroundColor: 'var(--accent-color)' }}
            />
          </span>
        </motion.div>
      </div>

      {/* Calibrated Scale Ticks */}
      <div className="relative h-3.5 text-[9px] font-mono tabular-nums theme-text-muted">
        {TICKS.map((tick) => {
          const pct = valueToRatio(tick) * 100;
          const active = tick === value;
          return (
            <button
              key={tick}
              type="button"
              onClick={() => onChange(tick)}
              style={{ left: `${pct}%` }}
              className={`absolute -translate-x-1/2 transition-colors duration-150 cursor-pointer hover:theme-text-primary ${
                active ? 'theme-text-primary font-semibold' : ''
              }`}
            >
              {tick}
            </button>
          );
        })}
      </div>
    </div>
  );
}
