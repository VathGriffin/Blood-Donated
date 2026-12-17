'use client';
import { useEffect, useRef, useState } from 'react';
import usePrefersReducedMotion from './usePrefersReducedMotion';

const easeOut = (t) => 1 - (1 - t) ** 3;
const identity = (n) => n;

/**
 * A number that counts up to `value` with an ease-out curve (from 0 the first time, then from
 * the previous value). Used for KPI tiles and the homepage stats.
 *
 * - `active`: start counting only once this turns true (e.g. when the block scrolls into view);
 *   until then it shows 0.
 * - `format`: turns the number into text (e.g. the locale's formatNumber).
 *
 * Anything that isn't a finite number ("—") is shown as is. With reduced motion the final value
 * shows at once, and the last frame is always exactly `value`, so nothing shifts afterwards.
 */
export default function CountUp({ value, active = true, duration = 700, format = identity }) {
  const reduced = usePrefersReducedMotion();
  const animate = !reduced && Number.isFinite(value);
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    if (!animate || !active) return undefined;
    const start = from.current;
    const whole = Number.isInteger(value) && Number.isInteger(start);
    let frame;
    let t0;
    const step = (now) => {
      t0 ??= now;
      const p = Math.min(1, (now - t0) / duration);
      const current = start + (value - start) * easeOut(p);
      setShown(p < 1 ? (whole ? Math.floor(current) : Number(current.toFixed(1))) : value);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    from.current = value;
    return () => cancelAnimationFrame(frame);
  }, [value, animate, active, duration]);

  if (!Number.isFinite(value)) return <>{value}</>;
  return <>{format(!active ? 0 : animate ? shown : value)}</>;
}
