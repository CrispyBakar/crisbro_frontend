import { apiFetch as fetch } from "@/lib/api-fetch";
import type { Promo, PromoReward } from "./promo";
import type { RedeemedVoucherList, RedeemTransaction, GetMyVouchersProps } from "./redeem-transactions";

export type GeneralPromo = Pick<Promo, "promo_id" | "name" | "start_date" | "end_date" | "terms_conditions" | "location_ids"> & {
  promo_rule?: { total_min: string | number | null } | null;
  user_max_claim: number;
  is_free_claim: boolean;
  claim_point_cost: number;
  promo_reward: Pick<PromoReward, "template" | "discount_amount" | "discount_is_percentage" | "discount_maximum"> | null;
  claimed_count: number;
  remaining_claims: number;
  points_required: number;
  can_claim: boolean;
};
export type GeneralClaim = RedeemTransaction & {
  promo_id: string;
  redeemed_type: "general";
  user_max_claim: number;
  claimed_count: number;
  remaining_claims: number;
};

const messages: Record<string, string> = {
  CLAIM_LIMIT_REACHED: "Batas klaim promo ini sudah tercapai.",
  INSUFFICIENT_POINTS: "Poin tidak cukup. Konfigurasi promo mungkin berubah menjadi berbayar. Muat ulang daftar sebelum mencoba lagi.",
  VOUCHER_UNAVAILABLE: "Voucher promo ini sudah habis.",
  PROMO_INACTIVE: "Promo sudah tidak tersedia.",
  PROMO_EXPIRED: "Promo sudah berakhir.",
  PROMO_NOT_STARTED: "Promo belum dimulai.",
  PROMO_CODES_DISABLED: "Kode voucher promo belum diaktifkan.",
  INVALID_CLAIM_CONFIGURATION: "Konfigurasi klaim promo belum lengkap.",
  CUSTOMER_NOT_SYNCED: "Akun kamu belum terhubung. Hubungi bantuan Crisbro.",
  PROMO_NOT_FOUND: "Promo tidak ditemukan.",
  "Please validate your phone number": "Verifikasi nomor WhatsApp kamu di halaman profil sebelum klaim.",
};
export class GeneralClaimError extends Error {
  uncertain: boolean;
  status?: number;
  constructor(message: string, uncertain = false, status?: number) {
    super(message);
    this.name = "GeneralClaimError";
    this.uncertain = uncertain;
    this.status = status;
  }
}
export const generalPromoErrorMessage = (body: unknown): string => {
  const error = body as { code?: string; message?: string | { code?: string; message?: string } } | null;
  const detail = error?.message;
  const code = typeof detail === "object" ? detail?.code : error?.code;
  const message = typeof detail === "string" ? detail : detail?.message;
  return (code && messages[code]) || (message && (messages[message] ?? message)) || "Gagal memproses promo. Coba lagi nanti.";
};
const uncertainMessage = "Hasil klaim belum dapat dipastikan. Periksa riwayat Voucherku dan refresh data sebelum mencoba lagi agar tidak klaim dua kali.";

export async function getGeneralPromos({ page = 1, limit = 20, sort_order = "desc" }: GetMyVouchersProps): Promise<RedeemedVoucherList<GeneralPromo>> {
  const params = new URLSearchParams({ page: String(page), limit: String(limit), sort_order });
  const res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/redeem-transactions/general-promos?${params}`, { credentials: "include" });
  if (!res.ok) throw new GeneralClaimError(generalPromoErrorMessage(await res.json().catch(() => null)), false, res.status);
  return (await res.json()).data;
}

export async function claimGeneralPromo(promoId: string): Promise<GeneralClaim> {
  let res: Response;
  try {
    res = await fetch(`${import.meta.env.VITE_API_BASE_URL}/redeem-transactions/general`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json", "x-csrf-protection": "1" },
      body: JSON.stringify({ promo_id: promoId }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new GeneralClaimError(uncertainMessage, true);
  }
  if (!res.ok) {
    if (res.status >= 500 || res.status === 408) throw new GeneralClaimError(uncertainMessage, true, res.status);
    throw new GeneralClaimError(generalPromoErrorMessage(await res.json().catch(() => null)), false, res.status);
  }
  try {
    const { data } = await res.json();
    if (!data?.redeem_transaction_id || !data?.promo_code) throw new Error("Missing claim result");
    return data;
  } catch {
    throw new GeneralClaimError(uncertainMessage, true);
  }
}
