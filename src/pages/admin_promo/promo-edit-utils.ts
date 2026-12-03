import type { PromoDetail } from "@/services/promo";
import type { Location } from "@/services/locations";
import { emptyPromoFormValues, createProductRow, type PromoFormValues } from "./promo-form-utils";
import { parseMaxQtyProducts, parseOrderTypes, toInputDate } from "./promo-detail-utils";

// Data promo lokal → nilai awal form edit. ID lokasi di DB berupa location_id
// (UUID) sehingga dipetakan balik ke runchise_id lewat daftar lokasi.
export const toPromoFormValues = (
  { promo, promo_rule, promo_reward }: PromoDetail,
  locations: Location[],
): PromoFormValues => {
  const byLocationId = new Map(
    locations
      .filter((location) => location.runchise_id != null)
      .map((location) => [location.location_id, location]),
  );
  const owner = byLocationId.get(promo.owner_location_id);
  const orderTypeIds = parseOrderTypes(promo_rule?.order_types).map(
    (orderType) => orderType.id,
  );
  // DB hanya menyimpan nama get_products; ID produk hanya tersedia dari
  // maximum_qty_applied_to_products
  const products = parseMaxQtyProducts(
    promo_rule?.maximum_qty_applied_to_products,
  );

  return {
    ...emptyPromoFormValues(),
    userMaxClaim: String(promo.user_max_claim ?? ""),
    isFreeClaim: promo.is_free_claim ?? true,
    claimPointCost: String(promo.claim_point_cost ?? 0),
    name: promo.name ?? "",
    goal: (promo.goal as PromoFormValues["goal"]) ?? "",
    promoType: promo.promo_type ?? "",
    termsConditions: promo.terms_conditions ?? "",
    startDate: toInputDate(promo.start_date),
    endDate: toInputDate(promo.end_date),
    discountValue: promo_reward?.discount_amount ?? "",
    totalMin: promo_rule?.total_min == null ? "" : String(promo_rule.total_min),
    rewardProductCondition:
      promo_reward?.reward_product_condition === "condition_and"
        ? "condition_and"
        : "condition_or",
    productRows: products.length
      ? products.map((product) =>
          createProductRow(
            { id: product.id, name: product.name },
            product.maximum_purchase,
          ),
        )
      : [createProductRow()],
    applyToOptionSet: promo_reward?.apply_to_option_set ?? true,
    ownerLocation: owner ? { id: owner.runchise_id, name: owner.name } : null,
    validLocation: {
      mode: "locations",
      selectAll: false,
      ids: promo.location_ids.flatMap((id) => {
        const location = byLocationId.get(id);
        return location ? [location.runchise_id] : [];
      }),
    },
    isOrderTypeEnabled: orderTypeIds.length > 0,
    orderTypeIds,
    usePromoCode: promo_rule?.use_promotion_code ?? false,
  };
};

