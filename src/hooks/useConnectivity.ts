import { useEffect } from 'react';
import { store, useApp } from '../app/store';

/** navigator.onLine is a hint; real provider checks live in integrations. */
export function useConnectivity(): boolean {
  const { online } = useApp();
  useEffect(() => {
    const update = () => store.setOnline(navigator.onLine);
    update();
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    window.addEventListener('focus', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      window.removeEventListener('focus', update);
    };
  }, []);
  return online;
}
