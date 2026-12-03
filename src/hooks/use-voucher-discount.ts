import { useQuery } from "@tanstack/react-query";
import { useCustomerProfile } from "./use-customer-profile";
import { getGeneralPromos, type GeneralPromo } from "@/services/general-promos";
import type { RedeemedVoucher } from "@/services/redeem-transactions";

// Riwayat backend lama belum memuat reward. Satu query bersama untuk semua
// kartu; jangan memanggil endpoint detail admin dari sesi customer.
export const useVoucherDiscount = (voucher: RedeemedVoucher) => {
  const { data: user } = useCustomerProfile();
  const storedReward = voucher.promo.promo_reward;
  const general = voucher.redeemed_type === "general";
  const query = useQuery({
    queryKey: ["general-promos", user?.user_id, "voucher-discounts"],
    enabled: Boolean(user?.user_id && general && !storedReward),
    queryFn: async () => {
      const rewards: Record<string, GeneralPromo["promo_reward"]> = {};
      let page = 1;
      let totalPages = 1;
      while (page <= totalPages) {
        const result = await getGeneralPromos({ page, limit: 100 });
        for (const promo of result.data) rewards[promo.promo_id] = promo.promo_reward;
        totalPages = result.meta.total_pages;
        page++;
      }
      return rewards;
    },
    staleTime: 60_000,
  });
  const reward = storedReward ?? (general ? query.data?.[voucher.promo.promo_id] : null);
  const amount = Number(reward?.discount_amount);
  const percentage = reward?.discount_is_percentage === true && Number.isFinite(amount) && amount > 0 && amount <= 100 ? amount : null;
  return { percentage, loading: general && !storedReward && query.isPending };
};
