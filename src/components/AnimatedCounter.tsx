import React, { useEffect, useRef, useState } from 'react';
import { interpolateValue } from '../utils/motionHelpers';

interface AnimatedCounterProps {
  value: number;
  format: (val: number) => string;
  durationMs?: number;
  className?: string;
}

/**
 * Smoothly eases numeric values (counts or byte sizes) in Bengali digits
 * while respecting prefers-reduced-motion.
 */
export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  value,
  format,
  durationMs = 680,
  className = '',
}) => {
  const [displayValue, setDisplayValue] = useState(value);
  const prevValueRef = useRef(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || durationMs <= 0) {
      setDisplayValue(value);
      prevValueRef.current = value;
      return;
    }

    const from = prevValueRef.current;
    if (from === value) {
      setDisplayValue(value);
      return;
    }

    const startTime = performance.now();
    let frameId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const next = interpolateValue(from, value, progress);
      setDisplayValue(progress >= 1 ? value : next);
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      } else {
        prevValueRef.current = value;
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, durationMs]);

  return <span className={className}>{format(Math.round(displayValue))}</span>;
};
