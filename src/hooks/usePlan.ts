import { useApp } from '../app/store';
import type { Plan } from '../domain/schemas';

/** The currently selected plan, or null. */
export function usePlan(): Plan | null {
  return useApp().plan;
}
