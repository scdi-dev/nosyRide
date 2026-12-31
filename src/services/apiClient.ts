/**
 * Client HTTP centralisé pour nosyRide.
 * En mode web / PWA, VITE_API_BASE_URL reste vide (même origine que server.ts).
 * Dans un futur build natif Capacitor, il suffit de renseigner l'URL HTTPS de l'API.
 */
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const DEFAULT_TIMEOUT_MS = 10_000;

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  const url = `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const message =
        (data && typeof data.error === 'string' && data.error) ||
        'Impossible de contacter le serveur nosyRide.';
      throw new ApiError(message, response.status);
    }

    return data as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError('Délai d’attente dépassé. Vérifiez votre connexion.', 408);
    }
    throw new ApiError(
      'Connexion impossible. Vérifiez votre réseau et réessayez.',
      0,
    );
  } finally {
    window.clearTimeout(timeoutId);
  }
}
