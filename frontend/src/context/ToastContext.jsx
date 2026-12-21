import { createContext, useCallback, useContext, useRef, useState } from 'react';
import { AlertIcon, CheckIcon } from '../components/Icons';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const idRef = useRef(0);

  const push = useCallback((message, kind = 'success') => {
    const id = ++idRef.current;
    setToasts((prev) => [...prev, { id, message, kind }]);
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 4000);
  }, []);

  const toast = useCallback((message) => push(message, 'success'), [push]);
  const toastError = useCallback((message) => push(message, 'error'), [push]);

  return (
    <ToastContext.Provider value={{ toast, toastError }}>
      {children}
      <div className="pointer-events-none fixed bottom-20 right-4 z-[70] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 md:bottom-6" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`animate-toast pointer-events-auto flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-pop ${
              t.kind === 'error'
                ? 'border-negative/30 text-negative'
                : 'border-accent/30 text-ink'
            }`}
            style={{ background: 'var(--surface)' }}
          >
            {t.kind === 'error' ? (
              <AlertIcon className="h-4 w-4 shrink-0" />
            ) : (
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent">
                <CheckIcon className="h-3 w-3" />
              </span>
            )}
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
