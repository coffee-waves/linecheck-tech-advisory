import { useEffect, useState } from 'react';
import { sanitizeHttpsUrl } from './deployMeta';

export interface SitePublicSettings {
  bookingCalendarUrl: string;
  founderPhotoUrl: string;
  source: 'env' | 'local' | 'unconfigured';
}

const STORAGE_BOOKING_URL = 'linecheck_booking_calendar_url';
const STORAGE_FOUNDER_PHOTO_URL = 'linecheck_founder_photo_url';

export const SITE_SETTINGS_EVENT = 'linecheck-site-settings-changed';

function getEnvSetting(key: 'VITE_BOOKING_CALENDAR_URL' | 'VITE_FOUNDER_PHOTO_URL'): string {
  const env = import.meta.env as Record<string, string | undefined>;
  return sanitizeHttpsUrl(env[key] ?? '');
}

export function readSitePublicSettings(): SitePublicSettings {
  const envBooking = getEnvSetting('VITE_BOOKING_CALENDAR_URL');
  const envPhoto = getEnvSetting('VITE_FOUNDER_PHOTO_URL');

  let localBooking = '';
  let localPhoto = '';

  if (typeof window !== 'undefined') {
    try {
      localBooking = sanitizeHttpsUrl(window.localStorage.getItem(STORAGE_BOOKING_URL) ?? '');
      localPhoto = sanitizeHttpsUrl(window.localStorage.getItem(STORAGE_FOUNDER_PHOTO_URL) ?? '');
    } catch {
      // Ignore storage access restrictions
    }
  }

  const bookingCalendarUrl = localBooking || envBooking;
  const founderPhotoUrl = localPhoto || envPhoto;

  const source: SitePublicSettings['source'] =
    localBooking || localPhoto
      ? 'local'
      : envBooking || envPhoto
        ? 'env'
        : 'unconfigured';

  return {
    bookingCalendarUrl,
    founderPhotoUrl,
    source,
  };
}

export function saveSitePublicSettings(input: {
  bookingCalendarUrl: string;
  founderPhotoUrl: string;
}): void {
  if (typeof window === 'undefined') return;
  try {
    const cleanBooking = sanitizeHttpsUrl(input.bookingCalendarUrl);
    const cleanPhoto = sanitizeHttpsUrl(input.founderPhotoUrl);

    if (cleanBooking) {
      window.localStorage.setItem(STORAGE_BOOKING_URL, cleanBooking);
    } else {
      window.localStorage.removeItem(STORAGE_BOOKING_URL);
    }

    if (cleanPhoto) {
      window.localStorage.setItem(STORAGE_FOUNDER_PHOTO_URL, cleanPhoto);
    } else {
      window.localStorage.removeItem(STORAGE_FOUNDER_PHOTO_URL);
    }

    window.dispatchEvent(new Event(SITE_SETTINGS_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function clearLocalSitePublicSettings(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_BOOKING_URL);
    window.localStorage.removeItem(STORAGE_FOUNDER_PHOTO_URL);
    window.dispatchEvent(new Event(SITE_SETTINGS_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function useSitePublicSettings(): SitePublicSettings {
  const [settings, setSettings] = useState<SitePublicSettings>(() => readSitePublicSettings());

  useEffect(() => {
    const sync = () => setSettings(readSitePublicSettings());
    window.addEventListener(SITE_SETTINGS_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(SITE_SETTINGS_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  return settings;
}
