export interface ActivationReference { text: string; expires_at: string | null }
// Prefer explicit server metadata; compatibility with the backend's signed-format
// reference embeds its server-selected expiry as base36 after the random token.
export function activationReference(data: { text: string; expires_at?: string | null }): ActivationReference {
  const explicit = data.expires_at ? Date.parse(data.expires_at) : NaN;
  const encoded = /No\.ref:([a-f0-9]{64})\.([a-z0-9]{1,11})(?:\s|$)/i.exec(data.text);
  const expiry = Number.isFinite(explicit) ? explicit : encoded ? parseInt(encoded[2], 36) : NaN;
  return { text: data.text, expires_at: Number.isFinite(expiry) && expiry > 0 && expiry < 8.64e15 ? new Date(expiry).toISOString() : null };
}
