import { useEffect, useRef } from 'react';
import { store, useApp } from '../app/store';

/** Polite announcements; errors use an assertive alert. */
export function AccessibleToast() {
  const { message } = useApp();
  const regionRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!message || !regionRef.current) return;
    regionRef.current.focus({ preventScroll: true });
    // The message occupies its own row above the screen; bring that row into
    // view instead of floating it over recovery controls or navigation.
    requestAnimationFrame(() => regionRef.current?.scrollIntoView({ block: 'nearest' }));
  }, [message]);

  if (!message) {
    return <div className="visually-hidden" aria-live="polite" aria-atomic="true" />;
  }
  return (
    <div className="toast-region">
      <div
        ref={regionRef}
        tabIndex={-1}
        className="toast"
        data-kind={message.kind}
        role={message.kind === 'error' ? 'alert' : 'status'}
        aria-live={message.kind === 'error' ? 'assertive' : 'polite'}
      >
        <div className="stack-sm" style={{ flex: 1 }}>
          <span>{message.text}</span>
          {message.details && message.details.length > 0 ? (
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 'var(--text-xs)' }}>
              {message.details.slice(0, 5).map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          ) : null}
        </div>
        <button type="button" onClick={store.dismissMessage} aria-label="Dismiss message">
          Close
        </button>
      </div>
    </div>
  );
}
