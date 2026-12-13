import { useEffect, useRef } from 'react';

let lastHapticTimestamp = 0;

/**
 * Triggers a very mild, crisp tactile vibration (default 10ms) on supported mobile devices.
 * Throttled so rapid pointerdown + click events never double-vibrate on a single tap.
 */
export function triggerMildHaptic(durationMs: number = 10): void {
  const now = Date.now();
  if (now - lastHapticTimestamp < 55) {
    return;
  }
  lastHapticTimestamp = now;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // Ignore on browsers/devices that do not support Vibration API
  }
}

interface BackHandlerEntry {
  id: string;
  priority: number;
  activatedSeq: number;
  onBack: () => void;
}

const activeBackHandlers = new Map<string, BackHandlerEntry>();
let activationSequence = 0;
let handlerIdCounter = 0;

// Tracks whether the current top history entry was pushed inside a real user gesture
// (Required by Android Chrome so edge-swipe back fires popstate instead of exiting the PWA/tab)
let hasGestureBackedHistoryEntry = false;

function ensureHistorySentinel(fromUserGesture: boolean): void {
  if (typeof window === 'undefined' || !window.history) return;
  try {
    const currentState = window.history.state;
    if (!currentState || !currentState.vyaparBackSentinel) {
      window.history.pushState(
        { vyaparBackSentinel: true, gestureBacked: fromUserGesture },
        ''
      );
      if (fromUserGesture) {
        hasGestureBackedHistoryEntry = true;
      }
    } else if (fromUserGesture && !hasGestureBackedHistoryEntry) {
      // Upgrade sentinel during a real user tap so Android Chrome never skips it on back-swipe
      window.history.pushState(
        { vyaparBackSentinel: true, gestureBacked: true },
        ''
      );
      hasGestureBackedHistoryEntry = true;
    }
  } catch {
    // Ignore history security errors in restricted iframes
  }
}

/**
 * Hook to register any open modal, drawer, popup, sub-view, or non-home tab
 * into the step-by-step mobile back-button / edge-swipe navigation stack.
 *
 * Higher `priority` numbers are closed first when the user swipes back.
 * Among equal priorities, the most recently opened one is closed first (LIFO).
 */
export function useBackHandler(
  isActive: boolean,
  onBack: () => void,
  priority: number = 50
): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  const idRef = useRef<string>('');
  if (!idRef.current) {
    handlerIdCounter += 1;
    idRef.current = `bh_${handlerIdCounter}`;
  }

  useEffect(() => {
    const id = idRef.current;
    if (isActive) {
      activationSequence += 1;
      activeBackHandlers.set(id, {
        id,
        priority,
        activatedSeq: activationSequence,
        onBack: () => onBackRef.current(),
      });
      ensureHistorySentinel(false);
    } else {
      activeBackHandlers.delete(id);
    }

    return () => {
      activeBackHandlers.delete(id);
    };
  }, [isActive, priority]);
}

/**
 * Top-level hook (mounted once in App.tsx) that:
 * 1. Provides mild haptic touch vibration whenever the user taps any interactive UI element.
 * 2. Intercepts phone hardware Back button & screen-edge swipe-back (`popstate`) to step
 *    backwards one open feature/modal/screen at a time instead of closing the app.
 */
export function useGlobalHapticAndBackNavigation(onRootExitAttempt?: () => void): void {
  const onRootExitRef = useRef(onRootExitAttempt);
  onRootExitRef.current = onRootExitAttempt;
  const lastExitAttemptRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    // Push initial history sentinel on mount
    ensureHistorySentinel(false);

    const isInteractiveElement = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const interactive = target.closest(
        'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), label, [role="button"], .cursor-pointer'
      );
      if (!interactive) return false;
      if (interactive instanceof HTMLElement && interactive.getAttribute('aria-disabled') === 'true') {
        return false;
      }
      return true;
    };

    // 1. Mild Haptic Feedback ONLY on buttons & interactive features + Gesture-backed History Sentinel
    const handlePointerDown = (e: PointerEvent) => {
      if (isInteractiveElement(e.target)) {
        triggerMildHaptic(9);
      }
    };

    const handleClick = (e: MouseEvent) => {
      // Ensure Android Chrome has a gesture-backed history sentinel whenever user clicks/taps
      ensureHistorySentinel(true);

      if (isInteractiveElement(e.target)) {
        triggerMildHaptic(9);
      }
    };

    // 2. Intercept mobile Back button / Edge-swipe back (popstate)
    const handlePopState = () => {
      // The browser just popped our sentinel entry
      hasGestureBackedHistoryEntry = false;

      if (activeBackHandlers.size > 0) {
        // Re-push sentinel immediately so the app stays open for subsequent back swipes
        ensureHistorySentinel(false);

        // Pick the topmost active feature (highest priority, then most recently opened)
        const handlers = Array.from(activeBackHandlers.values());
        handlers.sort((a, b) => {
          if (b.priority !== a.priority) {
            return b.priority - a.priority;
          }
          return b.activatedSeq - a.activatedSeq;
        });

        const topHandler = handlers[0];
        if (topHandler) {
          triggerMildHaptic(12);
          topHandler.onBack();
        }
        return;
      }

      // No modal, drawer, or sub-page is open (user is at root Home tab):
      // Require double-back within 2.2 seconds before letting the browser exit the app
      const now = Date.now();
      if (now - lastExitAttemptRef.current > 2200) {
        lastExitAttemptRef.current = now;
        ensureHistorySentinel(false);
        triggerMildHaptic(14);
        if (onRootExitRef.current) {
          onRootExitRef.current();
        }
      }
    };

    window.addEventListener('pointerdown', handlePointerDown, { passive: true, capture: true });
    window.addEventListener('click', handleClick, { passive: true, capture: true });
    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown, { capture: true });
      window.removeEventListener('click', handleClick, { capture: true });
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);
}
