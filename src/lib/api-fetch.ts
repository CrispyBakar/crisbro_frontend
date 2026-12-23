import { ApiSecurityError, errorCode, invalidSession, retryAfterSeconds, safeErrorMessage } from "./api-security";
import { revokeSession, sessionSnapshot } from "./session";

// All API services use this boundary. No monkey-patching browser fetch.
export const apiFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.origin);
  const publicAuth = /\/(login|login\/complete|register|forgot-password|reset-password)$/.test(url.pathname);
  const snapshot = sessionSnapshot();
  if (snapshot.invalid && !publicAuth) throw new ApiSecurityError("Sesi berakhir. Silakan login kembali.", 401, "SESSION_INVALID");
  const signal = init?.signal ? AbortSignal.any([init.signal, snapshot.signal]) : snapshot.signal;
  let res: Response;
  try { res = await globalThis.fetch(input, { ...init, signal, cache: "no-store" }); }
  catch (error) {
    if (snapshot.generation !== sessionSnapshot().generation) throw new ApiSecurityError("Sesi telah berubah.", 401, "SESSION_INVALID");
    throw error;
  }
  if (snapshot.generation !== sessionSnapshot().generation) throw new ApiSecurityError("Sesi telah berubah.", 401, "SESSION_INVALID");
  if (res.ok) {
    const readJson = res.json.bind(res);
    res.json = async () => {
      const data = await readJson();
      if (snapshot.generation !== sessionSnapshot().generation) throw new ApiSecurityError("Sesi telah berubah.", 401, "SESSION_INVALID");
      return data;
    };
    return res;
  }
  const body = await res.clone().json().catch(() => null);
  if (snapshot.generation !== sessionSnapshot().generation) throw new ApiSecurityError("Sesi telah berubah.", 401, "SESSION_INVALID");
  const code = errorCode(body);
  if (!snapshot.authenticated && res.status === 401 && code === "AUTH_REQUIRED" && /\/(me|profile)$/.test(url.pathname)) return res;
  if (!publicAuth && invalidSession(res.status, code)) {
    await revokeSession(code === "ACCOUNT_INACTIVE" || code === "ACCOUNT_DEACTIVATED" || code === "USER_INACTIVE");
    throw new ApiSecurityError("Sesi berakhir. Silakan login kembali.", res.status, code);
  }
  if (res.status === 429) throw new ApiSecurityError("Terlalu banyak permintaan. Tunggu sebelum mencoba kembali.", 429, code, retryAfterSeconds(res.headers.get("Retry-After")));
  if (code?.startsWith("ACTIVATION_")) throw new ApiSecurityError("Referensi aktivasi sudah tidak berlaku. Minta pesan aktivasi baru.", res.status, code);
  // Preserve safe structured promo-sync recovery metadata, never arbitrary error bodies.
  const fallback = res.status >= 500 ? "Layanan sedang bermasalah. Silakan coba lagi nanti." : "Permintaan tidak dapat diproses. Periksa data dan coba lagi.";
  const message = code === "ACCOUNT_INACTIVE" ? "Akun kamu dinonaktifkan. Hubungi admin Crisbar." : res.status >= 500 ? fallback : safeErrorMessage(typeof body?.message === "object" ? body.message?.message : body?.message, fallback);
  const safeBody = code === "PROMO_SYNC_FAILED" ? { message: { message: "Sinkronisasi promo belum selesai. Gunakan pemulihan sinkronisasi.", code, runchise_id: typeof body?.message?.runchise_id === "number" ? body.message.runchise_id : undefined } } : { message, ...(code ? { code } : {}) };
  return new Response(JSON.stringify(safeBody), { status: res.status, headers: { "Content-Type": "application/json" } });
};
