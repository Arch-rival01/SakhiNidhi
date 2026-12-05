import React, { useState, useEffect, useRef } from 'react';
import { registerToastHandler } from '../lib/toast';

const activeSubscribers = new Set();
let unregisterGlobal = null;

function dispatchToPrimary(toastPayload) {
  const primary = activeSubscribers.values().next().value;
  if (primary) {
    primary(toastPayload);
  }
}

export default function Toast() {
  const [toasts, setToasts] = useState([]);
  const timerRef = useRef(null);

  useEffect(() => {
    const handleToast = (t) => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      // Keep only the latest single toast so notifications never stack or flood the screen
      setToasts([t]);
      timerRef.current = setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== t.id));
        timerRef.current = null;
      }, 2400);
    };

    activeSubscribers.add(handleToast);
    if (!unregisterGlobal) {
      unregisterGlobal = registerToastHandler(dispatchToPrimary);
    }

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      activeSubscribers.delete(handleToast);
      if (activeSubscribers.size === 0 && unregisterGlobal) {
        unregisterGlobal();
        unregisterGlobal = null;
      }
    };
  }, []);

  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-24 left-1/2 -translate-x-1/2 z-[70] flex flex-col gap-2 w-full max-w-sm px-4 pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto p-4 rounded-2xl shadow-xl flex items-center justify-between gap-3 text-white font-bold text-sm sm:text-base animate-fade-in ${
            t.type === 'error'
              ? 'bg-[#D94E34] border-2 border-red-700'
              : t.type === 'info'
              ? 'bg-blue-600 border-2 border-blue-700'
              : 'bg-[#1B6B4A] border-2 border-emerald-800'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            {t.type === 'error' ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6 shrink-0" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            ) : t.type === 'info' ? (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6 shrink-0" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="16" x2="12" y2="12" />
                <line x1="12" y1="12" x2="12.01" y2="8" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-6 h-6 shrink-0" aria-hidden="true">
                <circle cx="12" cy="12" r="10" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            )}
            <span className="break-words">{t.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setToasts((prev) => prev.filter((i) => i.id !== t.id))}
            aria-label="Close notification"
            className="text-white/80 hover:text-white shrink-0 p-0.5 rounded-lg"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  );
}
