/**
 * Couche d'abstraction matérielle prête pour Capacitor.
 * Utilise aujourd'hui les API web standards (Geolocation, Vibration, Web Share)
 * et pourra être remplacée par @capacitor/geolocation, @capacitor/haptics, @capacitor/share.
 */
export interface GeoCoords {
  lat: number;
  lng: number;
  accuracy?: number;
}

export const platformService = {
  isNativeCapacitor(): boolean {
    const win = window as unknown as {Capacitor?: {isNativePlatform?: () => boolean}};
    return Boolean(win.Capacitor?.isNativePlatform?.());
  },

  isStandalonePWA(): boolean {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as {standalone?: boolean}).standalone === true
    );
  },

  hapticLight(enabled = true): void {
    if (!enabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(12);
    }
  },

  async getCurrentPosition(): Promise<GeoCoords | null> {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      return null;
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          }),
        () => resolve(null),
        {enableHighAccuracy: false, timeout: 6000, maximumAge: 60_000},
      );
    });
  },

  async shareText(title: string, text: string): Promise<'shared' | 'copied' | 'unavailable'> {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({title, text});
        return 'shared';
      } catch {
        return 'unavailable';
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text);
        return 'copied';
      } catch {
        return 'unavailable';
      }
    }
    return 'unavailable';
  },
};
