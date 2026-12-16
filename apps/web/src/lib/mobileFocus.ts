import { isMobileUi } from './viewport.ts';

const TEXT_INPUT_TYPES = new Set([
  'text', 'search', 'email', 'password', 'url', 'tel', 'number',
  'date', 'datetime-local', 'month', 'time', 'week',
]);

let installed = false;

function isTextField(el: HTMLElement): boolean {
  if (el instanceof HTMLTextAreaElement) return true;
  return el instanceof HTMLInputElement && TEXT_INPUT_TYPES.has((el.type || 'text').toLowerCase());
}

export function installMobileFocusGuard() {
  if (installed || typeof window === 'undefined' || typeof document === 'undefined') return;
  installed = true;

  const nativeFocus = HTMLElement.prototype.focus;
  let lastPointer: { target: EventTarget | null; at: number } = { target: null, at: 0 };
  let lastKeyAt = Number.NEGATIVE_INFINITY;

  document.addEventListener('pointerdown', (e) => {
    lastPointer = { target: e.target, at: performance.now() };
    lastKeyAt = Number.NEGATIVE_INFINITY;
  }, true);
  document.addEventListener('keydown', () => {
    lastKeyAt = performance.now();
  }, true);

  HTMLElement.prototype.focus = function (this: HTMLElement, options?: FocusOptions) {
    if (!isMobileUi() || !isTextField(this)) return nativeFocus.call(this, options);

    const now = performance.now();
    if (now - lastKeyAt < 1000) return nativeFocus.call(this, options);

    const tapped = lastPointer.target;
    if (now - lastPointer.at < 800 && tapped instanceof Node && (
      tapped === this || tapped.contains(this) || this.contains(tapped)
    )) return nativeFocus.call(this, options);

    // Ignore focus-on-open so a menu/dialog doesn't pop the keyboard by itself.
  };
}