import { Platform } from 'react-native';

/**
 * The web app's service worker (public/push-sw.js). It keeps the app on the
 * device so it opens without a connection, and shows notifications.
 */
export function registerServiceWorker(): Promise<ServiceWorkerRegistration> | null {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  return navigator.serviceWorker.register('/push-sw.js', { scope: '/' });
}

/** True in Safari on an iPhone or iPad when Homefarer isn't opened from the Home Screen. */
export function isIosBrowserTab(): boolean {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined') return false;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    (typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches);
  return ios && !standalone;
}
