export class ApiSecurityError extends Error {
  status: number;
  code?: string;
  retryAfter?: number;
  constructor(message: string, status: number, code?: string, retryAfter?: number) {
    super(message); this.name = "ApiSecurityError";
    this.status = status; this.code = code; this.retryAfter = retryAfter;
  }
}
export const errorCode = (body: unknown): string | undefined => {
  if (!body || typeof body !== "object") return undefined;
  const value = body as { code?: unknown; message?: unknown };
  if (typeof value.code === "string") return value.code;
  return value.message && typeof value.message === "object" ? errorCode(value.message) : undefined;
};
export const invalidSession = (status: number, code?: string) =>
  status === 401 || (status === 403 && ["ACCOUNT_INACTIVE", "ACCOUNT_DEACTIVATED", "USER_INACTIVE", "SESSION_INVALID", "SESSION_REVOKED"].includes(code ?? ""));
export const safeErrorMessage = (value: unknown, fallback = "Permintaan belum dapat diproses. Silakan coba lagi.") => {
  if (typeof value !== "string" || value.length > 300 || /(?:stack|prisma|sql|exception|\bat\s+\w+\s*\(|https?:\/\/|[\w.+-]+@[\w.-]+|(?:token|password|reference|no\.ref)\s*[:=]|\b\d{8,}\b)/i.test(value)) return fallback;
  return value;
};
export const retryAfterSeconds = (value: string | null, now = Date.now()) => {
  if (!value) return undefined;
  const numeric = Number(value);
  const seconds = Number.isFinite(numeric) ? numeric : (Date.parse(value) - now) / 1000;
  return Number.isFinite(seconds) ? Math.max(0, Math.ceil(seconds)) : undefined;
};
