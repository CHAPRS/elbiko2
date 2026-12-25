function getSessionSecret(): string {
  const secret = process.env.ADMIN_PASSWORD;
  if (!secret) {
    throw new Error('ADMIN_PASSWORD must be set');
  }
  return secret;
}

function base64UrlEncode(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function base64UrlDecode(input: string): Promise<Uint8Array> {
  const base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(base64.length + (4 - (base64.length % 4)) % 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function getKey(): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(getSessionSecret());
  return crypto.subtle.importKey(
    'raw',
    keyData,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export const ADMIN_ROLES = ['OWNER', 'DISPATCHER', 'MASTER'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export async function createAdminSessionToken(
  role: AdminRole = 'OWNER',
  impersonatedBy: AdminRole | null = null
): Promise<string> {
  const key = await getKey();
  const payloadObj: { type: string; role: AdminRole; imp?: AdminRole } = { type: 'admin', role };
  if (impersonatedBy) payloadObj.imp = impersonatedBy;
  const payload = new TextEncoder().encode(JSON.stringify(payloadObj));
  const signature = await crypto.subtle.sign('HMAC', key, payload as any);
  return `${base64UrlEncode(payload.buffer)}.${base64UrlEncode(signature)}`;
}

export interface AdminSessionResult {
  valid: boolean;
  role: AdminRole | null;
  impersonatedBy: AdminRole | null;
}

export async function verifyAdminSessionToken(token: string | undefined): Promise<AdminSessionResult> {
  if (!token) return { valid: false, role: null, impersonatedBy: null };

  try {
    getSessionSecret();
  } catch {
    return { valid: false, role: null, impersonatedBy: null };
  }

  const [payloadB64, signatureB64] = token.split('.');
  if (!payloadB64 || !signatureB64) return { valid: false, role: null, impersonatedBy: null };

  try {
    const payload = await base64UrlDecode(payloadB64);
    const key = await getKey();
    const signature = await base64UrlDecode(signatureB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      signature as any,
      payload as any
    );
    if (!valid) return { valid: false, role: null, impersonatedBy: null };

    const text = new TextDecoder().decode(payload);
    let role: AdminRole = 'OWNER';
    let impersonatedBy: AdminRole | null = null;

    if (text === 'admin') {
      role = 'OWNER';
    } else {
      const parsed = JSON.parse(text);
      if (ADMIN_ROLES.includes(parsed.role)) {
        role = parsed.role as AdminRole;
      }
      // Флаг «просмотр от имени»: OWNER смотрит интерфейс мастера
      if (ADMIN_ROLES.includes(parsed.imp)) {
        impersonatedBy = parsed.imp as AdminRole;
      }
    }

    return { valid: true, role, impersonatedBy };
  } catch {
    return { valid: false, role: null, impersonatedBy: null };
  }
}
