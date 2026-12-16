/** Shared mobile breakpoint and checks for layout, menus, and focus behavior. */

export const MOBILE_BREAKPOINT = 640;

export function isMobileViewport(): boolean {
  return typeof window !== 'undefined' && window.innerWidth < MOBILE_BREAKPOINT;
}

/** Phones/tablets: coarse primary pointer (also true in browser device emulation). */
export function isTouchDevice(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)')?.matches === true;
}

export function isMobileUi(): boolean {
  return isMobileViewport() || isTouchDevice();
}