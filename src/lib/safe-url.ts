export type RedirectKind = "internal" | "external";
export function safeUrl(value: unknown, kind: RedirectKind, origin = window.location.origin): string | null {
  if (typeof value !== "string" || !value || value !== value.trim()) return null;
  // Reject controls, backslashes and encoded structural separators (including nested encoding).
  if (Array.from(value).some(char => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127 || char === "\\") || /%(?:25|2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(value)) return null;
  try {
    decodeURIComponent(value); // malformed percent encodings must not pass URL's permissive parser
    if (value.startsWith("//")) return null;
    if (kind === "external" && !/^https:\/\//i.test(value)) return null;
    if (kind === "internal" && !value.startsWith("/") && !/^https?:\/\//i.test(value)) return null;
    const parsed = new URL(value, origin);
    if (parsed.username || parsed.password || !parsed.hostname) return null;
    if (kind === "external") return parsed.protocol === "https:" ? parsed.href : null;
    if (parsed.origin !== new URL(origin).origin || !["http:", "https:"].includes(parsed.protocol)) return null;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch { return null; }
}
export const validBannerDestination = (kind: string, value: unknown) =>
  kind === "disable" || kind === "orderulang" || ((kind === "internal" || kind === "external") && safeUrl(value, kind) !== null);
