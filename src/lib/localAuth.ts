const LOCAL_CREDENTIAL_KEY = 'post_admin_local_credential_v1';
const PBKDF2_ITERATIONS = 100_000;
const MIN_PASSWORD_LENGTH = 8;

interface LocalCredential {
  salt: string;
  hash: string;
  iterations: number;
  updatedAt: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(encoded: string): Uint8Array {
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function deriveHash(password: string, salt: Uint8Array, iterations: number): Promise<Uint8Array> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    throw new Error('Secure password hashing requires HTTPS or localhost.');
  }
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const saltBuffer = new Uint8Array(salt).buffer;
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuffer,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(derivedBits);
}

function readCredential(): LocalCredential | null {
  try {
    const raw = window.localStorage.getItem(LOCAL_CREDENTIAL_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LocalCredential>;
    if (
      typeof parsed.salt !== 'string' ||
      typeof parsed.hash !== 'string' ||
      typeof parsed.iterations !== 'number'
    ) {
      return null;
    }
    return {
      salt: parsed.salt,
      hash: parsed.hash,
      iterations: parsed.iterations,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return null;
  }
}

export function hasLocalPassword(): boolean {
  return readCredential() !== null;
}

export async function setLocalPassword(newPassword: string): Promise<void> {
  if (newPassword.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await deriveHash(newPassword, salt, PBKDF2_ITERATIONS);
  const record: LocalCredential = {
    salt: bytesToBase64(salt),
    hash: bytesToBase64(hash),
    iterations: PBKDF2_ITERATIONS,
    updatedAt: new Date().toISOString(),
  };
  window.localStorage.setItem(LOCAL_CREDENTIAL_KEY, JSON.stringify(record));
}

export async function verifyLocalPassword(password: string): Promise<boolean> {
  const credential = readCredential();
  if (!credential || !password) return false;
  try {
    const salt = base64ToBytes(credential.salt);
    const expectedHash = base64ToBytes(credential.hash);
    const candidateHash = await deriveHash(password, salt, credential.iterations);
    return constantTimeEqual(candidateHash, expectedHash);
  } catch {
    return false;
  }
}

export async function changeLocalPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const existing = readCredential();
  if (existing) {
    if (!currentPassword) {
      throw new Error('Enter your current admin password.');
    }
    const ok = await verifyLocalPassword(currentPassword);
    if (!ok) {
      throw new Error('Current password is incorrect.');
    }
    if (newPassword === currentPassword) {
      throw new Error('New password must be different from your current password.');
    }
  }
  await setLocalPassword(newPassword);
}
