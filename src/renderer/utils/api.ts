import type { ChurchDeskApi } from '../../../electron/preload';

declare global {
  interface Window {
    churchDesk?: ChurchDeskApi;
  }
}

export function getApi(): ChurchDeskApi {
  if (!window.churchDesk) {
    throw new Error(
      'ChurchDesk desktop bridge is unavailable. Please run ChurchDesk using the desktop app.',
    );
  }
  return window.churchDesk;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
