'use client';
import usePrefersReducedMotion from './usePrefersReducedMotion';

/**
 * Props for a Recharts series (<Bar>, <Area>, <Line>, <Pie>) so every chart enters the same way:
 * a short ease-out instead of Recharts' 1.5 s default, and no animation with reduced motion
 * (Recharts animates in JavaScript, so the global CSS rule can't stop it).
 */
export default function useChartMotion() {
  const reduced = usePrefersReducedMotion();
  return { isAnimationActive: !reduced, animationDuration: 600, animationEasing: 'ease-out' };
}
