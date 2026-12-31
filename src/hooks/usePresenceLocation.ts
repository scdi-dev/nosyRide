import {useEffect, useRef} from 'react';
import {updateMyLiveLocation} from '../services/api';

const STORAGE_KEY = 'nosyride-share-location';

export function isLocationSharingEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setLocationSharingEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
  } catch {
    // Ignorer
  }
  window.dispatchEvent(new CustomEvent('nosyride:location-sharing', {detail: enabled}));
}

/**
 * Partage discret de la position GPS de l'utilisateur connecté vers user_locations
 * (utilisé par la carte temps réel Administrateur / Super Admin).
 */
export function usePresenceLocation(userId: string | null | undefined, enabled = true) {
  const lastPushRef = useRef<number>(0);

  useEffect(() => {
    if (!userId || !enabled || typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    let watchId: number | null = null;
    let active = isLocationSharingEnabled();

    const pushPosition = (pos: GeolocationPosition, force = false) => {
      const now = Date.now();
      if (!force && now - lastPushRef.current < 15000) return;
      lastPushRef.current = now;
      const {latitude, longitude, accuracy, heading, speed} = pos.coords;
      const speedKmh = typeof speed === 'number' && speed >= 0 ? speed * 3.6 : null;
      void updateMyLiveLocation(
        latitude,
        longitude,
        typeof accuracy === 'number' ? accuracy : null,
        typeof heading === 'number' && Number.isFinite(heading) ? heading : null,
        speedKmh,
      ).catch(() => {
        // Hors-ligne ou migration non encore appliquée : ignorer silencieusement
      });
    };

    const startWatch = () => {
      if (watchId !== null) return;
      navigator.geolocation.getCurrentPosition(
        (pos) => pushPosition(pos, true),
        () => {
          // Permission non accordée ou indisponible
        },
        {enableHighAccuracy: true, maximumAge: 10000, timeout: 10000},
      );
      watchId = navigator.geolocation.watchPosition(
        (pos) => pushPosition(pos, false),
        () => {
          // Ignorer si refusé
        },
        {enableHighAccuracy: true, maximumAge: 10000, timeout: 15000},
      );
    };

    const stopWatch = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
    };

    if (active) startWatch();

    const onToggle = (ev: Event) => {
      const next = Boolean((ev as CustomEvent).detail);
      active = next;
      if (next) startWatch();
      else stopWatch();
    };

    window.addEventListener('nosyride:location-sharing', onToggle);

    return () => {
      window.removeEventListener('nosyride:location-sharing', onToggle);
      stopWatch();
    };
  }, [userId, enabled]);
}
