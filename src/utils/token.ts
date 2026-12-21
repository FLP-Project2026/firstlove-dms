/**
 * Generates a cryptographically secure 256-bit (64 lowercase hex chars) token
 * for unguessable courier mobile run URLs.
 */
export function generateSecureToken(): string {
  const bytes = new Uint8Array(32);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generates a Firestore-safe document ID matching ^[a-zA-Z0-9_-]+$.
 */
export function generateSafeId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'doc';
  const rand = new Uint8Array(8);
  window.crypto.getRandomValues(rand);
  const hex = Array.from(rand, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${cleanPrefix}_${Date.now().toString(36)}_${hex}`;
}

export function normalizeCode(raw: string, fallback = 'CODE'): string {
  const cleaned = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || fallback;
}

export function buildCourierRunUrl(accessToken: string): string {
  return `${window.location.origin}/courier/run/${accessToken}`;
}

export function extractCourierTokenFromLocation(): string | null {
  const pathMatch = window.location.pathname.match(/^\/courier\/run\/([a-f0-9]{64})\/?$/i);
  if (pathMatch) return pathMatch[1].toLowerCase();
  const hashMatch = window.location.hash.match(/^#\/courier\/run\/([a-f0-9]{64})\/?$/i);
  if (hashMatch) return hashMatch[1].toLowerCase();
  return null;
}

export function isValidCourierToken(token: string | null | undefined): token is string {
  return typeof token === 'string' && /^[a-f0-9]{64}$/.test(token);
}

export function buildWhatsAppShareUrl(phone: string, courierName: string, runNumber: string, runUrl: string, count: number): string {
  const digits = phone.replace(/[^\d+]/g, '');
  let normalized = digits.replace(/^\+/, '');
  if (normalized.startsWith('0')) {
    normalized = '62' + normalized.slice(1);
  }
  const message = `Halo ${courierName},\n\nTugas pengiriman First Love Patisserie (${runNumber} — ${count} pengiriman) sudah siap.\n\nSilakan buka tautan berikut untuk melihat alamat dan mengunggah bukti pengiriman:\n${runUrl}\n\nTerima kasih.`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}
