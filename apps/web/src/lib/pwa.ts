/** PWA plumbing: register the service worker and expose the browser install prompt. */

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let installPrompt: InstallPromptEvent | null = null;

export function initPwa() {
  if (typeof window === 'undefined') return;

  window.addEventListener('beforeinstallprompt', (event) => {
    // Keep the browser's install prompt until the user picks "Install app" in Help.
    event.preventDefault();
    installPrompt = event as InstallPromptEvent;
  });
  window.addEventListener('appinstalled', () => {
    installPrompt = null;
  });

  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      void navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {});
    });
  }
}

export function canInstallApp(): boolean {
  return !!installPrompt;
}

export type InstallResult = 'accepted' | 'dismissed' | 'unavailable';

export async function promptInstallApp(): Promise<InstallResult> {
  const prompt = installPrompt;
  if (!prompt) return 'unavailable';
  installPrompt = null;
  await prompt.prompt();
  const choice = await prompt.userChoice;
  return choice.outcome;
}
