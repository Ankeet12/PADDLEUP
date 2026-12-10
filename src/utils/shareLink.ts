export function sanitizeShareOrigin(rawUrl: string | null | undefined): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.includes('MY_APP_URL')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.hostname.toLowerCase().includes('aistudio.google.com')) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function buildRoomInviteUrl(
  roomCode: string,
  appUrlOverride?: string | null,
  browserOrigin?: string | null
): string {
  const cleanCode = roomCode.trim().toUpperCase();
  const origin =
    sanitizeShareOrigin(appUrlOverride) ??
    sanitizeShareOrigin(
      browserOrigin ?? (typeof window !== 'undefined' ? window.location.origin : null)
    ) ??
    '';
  if (!origin) return `?room=${encodeURIComponent(cleanCode)}`;
  return `${origin}/?room=${encodeURIComponent(cleanCode)}`;
}
