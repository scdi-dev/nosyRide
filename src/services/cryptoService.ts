/**
 * Chiffrement de session AES-GCM (Web Crypto API) en mémoire uniquement.
 * Aucune clé n'est persistée dans localStorage ni codée en dur.
 */
let sessionKeyPromise: Promise<CryptoKey | null> | null = null;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function getOrCreateSessionKey(): Promise<CryptoKey | null> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    return Promise.resolve(null);
  }
  if (!sessionKeyPromise) {
    sessionKeyPromise = window.crypto.subtle
      .generateKey({name: 'AES-GCM', length: 256}, false, ['encrypt', 'decrypt'])
      .catch(() => null);
  }
  return sessionKeyPromise;
}

export async function encryptLocalMessage(
  plaintext: string,
): Promise<{ciphertext: string; iv: string}> {
  const key = await getOrCreateSessionKey();
  if (!key) {
    return {
      ciphertext: bytesToBase64(new TextEncoder().encode(plaintext)),
      iv: 'plain-fallback',
    };
  }

  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const encrypted = await window.crypto.subtle.encrypt(
    {name: 'AES-GCM', iv},
    key,
    encoded,
  );
  return {
    ciphertext: bytesToBase64(new Uint8Array(encrypted)),
    iv: bytesToBase64(iv),
  };
}

export async function decryptLocalMessage(
  ciphertext: string,
  iv: string,
): Promise<string> {
  if (iv === 'plain-fallback') {
    try {
      return new TextDecoder().decode(base64ToBytes(ciphertext));
    } catch {
      return '';
    }
  }

  const key = await getOrCreateSessionKey();
  if (!key) return 'Message chiffré';

  try {
    const ivBytes = base64ToBytes(iv);
    const cipherBytes = base64ToBytes(ciphertext);
    const decrypted = await window.crypto.subtle.decrypt(
      {name: 'AES-GCM', iv: new Uint8Array(ivBytes)},
      key,
      new Uint8Array(cipherBytes),
    );
    return new TextDecoder().decode(decrypted);
  } catch {
    return 'Message protégé (session différente)';
  }
}
