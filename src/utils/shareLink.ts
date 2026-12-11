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

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall back to execCommand below for embedded iframes or restricted clipboard contexts
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
