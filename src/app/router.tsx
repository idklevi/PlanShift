import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  window.addEventListener('popstate', emit);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('popstate', emit);
  };
}

function currentPath(): string {
  return typeof window === 'undefined' ? '/' : window.location.pathname || '/';
}

export function usePath(): string {
  return useSyncExternalStore(subscribe, currentPath, () => '/');
}

export function navigate(to: string, opts: { replace?: boolean } = {}): void {
  if (currentPath() === to) return;
  if (opts.replace) window.history.replaceState({}, '', to);
  else window.history.pushState({}, '', to);
  emit();
  window.scrollTo({ top: 0 });
}

export function goBack(fallback = '/'): void {
  if (window.history.length > 1) window.history.back();
  else navigate(fallback, { replace: true });
}
