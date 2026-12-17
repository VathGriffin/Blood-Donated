'use client';
import { useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';
let mediaQuery; // created once: getSnapshot runs on every render of every consumer
const mql = () => (mediaQuery ??= typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(QUERY) : null);

const subscribe = (onChange) => {
  const m = mql();
  m?.addEventListener?.('change', onChange);
  return () => m?.removeEventListener?.('change', onChange);
};

/**
 * True when the visitor asked the OS for less motion. CSS animations are already cut by the
 * global rule in lib/theme.js; this is for motion driven from JavaScript (counters, chart
 * entrances, timed transitions). Server rendering (and hydration) assume reduced motion, so
 * nothing animates before the browser has answered.
 */
export default function usePrefersReducedMotion() {
  return useSyncExternalStore(subscribe, () => mql()?.matches ?? true, () => true);
}
