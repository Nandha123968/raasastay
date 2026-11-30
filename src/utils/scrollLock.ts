import { useEffect } from 'react';

export interface ScrollLockState {
  activeLocks: number;
  previousOverflow: string;
  previousPaddingRight: string;
}

export function createScrollLockController() {
  const state: ScrollLockState = {
    activeLocks: 0,
    previousOverflow: '',
    previousPaddingRight: '',
  };

  return {
    acquire(
      measureScrollbarDelta: () => number,
      applyStyles: (overflow: string, paddingRight: string) => void,
      readCurrentStyles: () => { overflow: string; paddingRight: string }
    ): number {
      if (state.activeLocks === 0) {
        const current = readCurrentStyles();
        state.previousOverflow = current.overflow;
        state.previousPaddingRight = current.paddingRight;
        const delta = Math.max(0, Math.round(measureScrollbarDelta()));
        // Only apply padding compensation if scrollbar-gutter: stable did NOT already reserve the gutter
        const nextPadding = delta > 0 ? `${delta}px` : current.paddingRight;
        applyStyles('hidden', nextPadding);
      }
      state.activeLocks += 1;
      return state.activeLocks;
    },

    release(applyStyles: (overflow: string, paddingRight: string) => void): number {
      if (state.activeLocks <= 0) {
        state.activeLocks = 0;
        return 0;
      }
      state.activeLocks -= 1;
      if (state.activeLocks === 0) {
        applyStyles(state.previousOverflow, state.previousPaddingRight);
      }
      return state.activeLocks;
    },

    getCount(): number {
      return state.activeLocks;
    },
  };
}

const documentScrollLock = createScrollLockController();

function hasStableScrollbarGutter(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  try {
    const gutter = window.getComputedStyle(document.documentElement).getPropertyValue('scrollbar-gutter');
    return gutter.includes('stable');
  } catch {
    return false;
  }
}

function measureDocumentScrollbarWidth(): number {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 0;
  if (hasStableScrollbarGutter()) {
    // Modern browsers with scrollbar-gutter: stable keep the gutter reserved automatically,
    // so adding paddingRight would double-compensate and shift the page left.
    return 0;
  }
  return Math.max(0, window.innerWidth - document.documentElement.clientWidth);
}

/**
 * Locks background page scroll while a modal/drawer is open without shifting layout or shaking
 * the viewport on open/close. Reference-counted so overlapping modals unlock cleanly.
 */
export function useBodyScrollLock(isLocked: boolean): void {
  useEffect(() => {
    if (!isLocked || typeof document === 'undefined') return;

    const readStyles = () => ({
      overflow: document.body.style.overflow,
      paddingRight: document.body.style.paddingRight,
    });

    const applyStyles = (overflow: string, paddingRight: string) => {
      document.body.style.overflow = overflow;
      document.body.style.paddingRight = paddingRight;
    };

    documentScrollLock.acquire(measureDocumentScrollbarWidth, applyStyles, readStyles);

    return () => {
      documentScrollLock.release(applyStyles);
    };
  }, [isLocked]);
}
