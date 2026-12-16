// Mobile sidebar drawer history. The drawer's open state lives in ?sidebar=open so the browser
// Back button closes the drawer instead of leaving the route. Opening pushes a history entry;
// closing replaces the current one. Any in-app navigation closes the drawer first (see router.ts).
import { useUI } from './store/ui.ts';

function drawerUrl(open: boolean): string {
  const u = new URL(window.location.href);
  if (open) u.searchParams.set('sidebar', 'open');
  else u.searchParams.delete('sidebar');
  return u.pathname + u.search + u.hash;
}

/** Opening the drawer adds a history entry, so Back closes it before changing the route. */
export function pushSidebarOpen() {
  if (window.innerWidth >= 600) return;
  const next = drawerUrl(true);
  if (next === window.location.pathname + window.location.search + window.location.hash) return;
  window.history.pushState(null, '', next);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** Closing the drawer drops ?sidebar=open from the current entry without adding history. */
export function replaceSidebarClosed() {
  const next = drawerUrl(false);
  if (next === window.location.pathname + window.location.search + window.location.hash) return;
  window.history.replaceState(null, '', next);
  useUI.getState().set({ sidebarOpen: false, sidebarPeek: false });
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/** True when the mobile drawer is currently open (URL is the source of truth). */
export function mobileDrawerOpen(): boolean {
  return window.innerWidth < 600 && new URL(window.location.href).searchParams.get('sidebar') === 'open';
}
