import { useApp } from '../app/store';
import { useClock } from './useClock';

/**
 * Real time for ordinary plans. Example plans keep one fixed, labelled clock so
 * an in-progress demonstration never contradicts the actual time of day.
 */
export function usePlanNow(intervalMs = 20000): number {
  const app = useApp();
  const real = useClock(intervalMs);
  return app.plan?.synthetic && app.plan.demoNow ? app.plan.demoNow : real;
}
