import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  AlertOctagon,
  AlertTriangle,
  Info,
  X,
} from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastPayload {
  type: ToastType;
  title: string;
  message?: string;
  duration?: number;
  groupKey?: string;
}

interface ToastItem extends ToastPayload {
  id: string;
  count?: number;
}

type ToastListener = (payload: ToastPayload) => void;
const listeners = new Set<ToastListener>();

/**
 * Global imperative helper to trigger a toast notification from anywhere in the app
 * (components, CRUD handlers, storage utilities, or global error handlers).
 */
export function showToast(payload: ToastPayload) {
  window.setTimeout(() => {
    listeners.forEach((listener) => listener(payload));
  }, 0);
}

interface ToastContextValue {
  notify: (payload: ToastPayload) => void;
}

const ToastContext = createContext<ToastContextValue>({
  notify: showToast,
});

export const useToast = () => useContext(ToastContext);

export const ToastProvider: React.FC<{ children: React.ReactNode; lang?: 'hi' | 'en' }> = ({
  children,
  lang = 'en',
}) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timerMapRef = useRef<Map<string, number>>(new Map());

  const removeToast = useCallback((id: string) => {
    const existingTimer = timerMapRef.current.get(id);
    if (existingTimer) {
      window.clearTimeout(existingTimer);
      timerMapRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const scheduleRemoval = useCallback(
    (id: string, duration: number) => {
      const existingTimer = timerMapRef.current.get(id);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
      }
      if (duration > 0) {
        const timer = window.setTimeout(() => {
          timerMapRef.current.delete(id);
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, duration);
        timerMapRef.current.set(id, timer);
      }
    },
    []
  );

  const addToast = useCallback(
    (payload: ToastPayload) => {
      const duration = payload.duration ?? (payload.type === 'error' ? 4500 : 2200);
      const effectiveGroup =
        payload.groupKey || (payload.type === 'info' ? `title:${payload.title}` : undefined);

      let targetId = '';

      setToasts((prev) => {
        if (effectiveGroup) {
          const matchIdx = prev.findIndex(
            (t) => (t.groupKey || `title:${t.title}`) === effectiveGroup
          );
          if (matchIdx > -1) {
            const matched = prev[matchIdx];
            targetId = matched.id;
            const updated: ToastItem = {
              ...payload,
              id: matched.id,
              groupKey: effectiveGroup,
              count: (matched.count || 1) + 1,
            };
            const others = prev.filter((t) => t.id !== matched.id);
            return [updated, ...others].slice(0, 3);
          }
        }

        const newId = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        targetId = newId;
        const nextItem: ToastItem = {
          ...payload,
          id: newId,
          groupKey: effectiveGroup,
          count: 1,
        };
        const trimmed = [nextItem, ...prev].slice(0, 3);
        const keptIds = new Set(trimmed.map((x) => x.id));
        prev.forEach((old) => {
          if (!keptIds.has(old.id)) {
            const oldTimer = timerMapRef.current.get(old.id);
            if (oldTimer) {
              window.clearTimeout(oldTimer);
              timerMapRef.current.delete(old.id);
            }
          }
        });
        return trimmed;
      });

      window.setTimeout(() => {
        if (targetId) {
          scheduleRemoval(targetId, duration);
        }
      }, 0);
    },
    [scheduleRemoval]
  );

  useEffect(() => {
    listeners.add(addToast);
    return () => {
      listeners.delete(addToast);
    };
  }, [addToast]);

  useEffect(() => {
    const timers = timerMapRef.current;
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId));
      timers.clear();
    };
  }, []);

  // Global uncaught error & unhandled promise rejection listeners
  useEffect(() => {
    const handleWindowError = (event: ErrorEvent) => {
      const msg = event.message || '';
      if (
        msg.includes('ResizeObserver') ||
        msg.includes('WebSocket') ||
        msg.includes('vite')
      ) {
        return;
      }
      addToast({
        type: 'error',
        title: lang === 'hi' ? 'सिस्टम एरर (Unexpected Error)' : 'Unexpected Error Detected',
        message: msg || (lang === 'hi' ? 'कोई अनपेक्षित तकनीकी समस्या आई।' : 'An unexpected runtime issue occurred.'),
        duration: 5000,
      });
    };

    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reasonMsg =
        event.reason?.message ||
        (typeof event.reason === 'string' ? event.reason : '');
      if (
        !reasonMsg ||
        reasonMsg.includes('WebSocket') ||
        reasonMsg.includes('vite') ||
        reasonMsg.includes('AbortError')
      ) {
        return;
      }
      addToast({
        type: 'error',
        title: lang === 'hi' ? 'प्रोसेस फेल हुआ (Operation Error)' : 'Operation Failed',
        message: reasonMsg,
        duration: 5000,
      });
    };

    window.addEventListener('error', handleWindowError);
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    return () => {
      window.removeEventListener('error', handleWindowError);
      window.removeEventListener('unhandledrejection', handleUnhandledRejection);
    };
  }, [addToast, lang]);

  return (
    <ToastContext.Provider value={{ notify: addToast }}>
      {children}

      {/* Sleek Stacked Card-Deck Floating Notification Container (Never fills down the screen!) */}
      <div className="fixed top-2.5 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-24px)] max-w-sm pointer-events-none">
        <div className="relative h-14">
          <AnimatePresence initial={false}>
            {toasts.map((t, index) => {
              const styleConfig = {
                success: {
                  bg: 'bg-emerald-950/95 border-emerald-500/70 text-white',
                  iconBg: 'bg-emerald-500/20 text-emerald-400',
                  Icon: CheckCircle2,
                },
                error: {
                  bg: 'bg-rose-950/95 border-rose-500/75 text-white',
                  iconBg: 'bg-rose-500/20 text-rose-400',
                  Icon: AlertOctagon,
                },
                warning: {
                  bg: 'bg-amber-950/95 border-amber-500/75 text-white',
                  iconBg: 'bg-amber-500/20 text-amber-400',
                  Icon: AlertTriangle,
                },
                info: {
                  bg: 'bg-slate-900/95 border-blue-500/70 text-white',
                  iconBg: 'bg-blue-500/20 text-blue-400',
                  Icon: Info,
                },
              }[t.type];

              const IconComp = styleConfig.Icon;
              const offsetY = index * 5;
              const scale = 1 - index * 0.045;
              const opacity = index === 0 ? 1 : index === 1 ? 0.8 : 0.45;

              return (
                <motion.div
                  key={t.id}
                  initial={{ opacity: 0, y: -18, scale: 0.94 }}
                  animate={{
                    opacity,
                    y: offsetY,
                    scale,
                  }}
                  exit={{ opacity: 0, y: -14, scale: 0.92 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                  style={{ zIndex: 30 - index }}
                  className={`absolute inset-x-0 top-0 pointer-events-auto rounded-2xl border px-3 py-2 shadow-xl backdrop-blur-md flex items-center gap-2.5 ${styleConfig.bg}`}
                >
                  <div
                    className={`w-6 h-6 rounded-xl flex items-center justify-center shrink-0 ${styleConfig.iconBg}`}
                  >
                    <IconComp className="w-3.5 h-3.5" />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-[11px] font-black tracking-tight leading-tight truncate">
                        {t.title}
                      </p>
                    </div>
                    {t.message && (
                      <p className="text-[10.5px] font-semibold text-slate-200/90 leading-tight truncate mt-0.5">
                        {t.message}
                      </p>
                    )}
                  </div>

                  {index === 0 && (
                    <button
                      type="button"
                      onClick={() => removeToast(t.id)}
                      className="p-1 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </motion.div>
              );
            })}
          </AnimatePresence>
        </div>
      </div>
    </ToastContext.Provider>
  );
};
