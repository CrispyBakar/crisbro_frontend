import type {
  CreatePromoRequest,
  PromoType,
  UpdatePromoRequest,
} from "@/services/promo";
import type { SelectedProduct } from "./ProductSelect";
import type { SelectedLocation } from "./LocationSelect";
import type { LocationSelection } from "./LocationMultiSelect";

export type PromoCodeUsageType = "single" | "multiple";

export type ProductRow = {
  key: number;
  product: SelectedProduct | null;
  maxQty: string;
};

let productRowKey = 0;
export const createProductRow = (
  product: SelectedProduct | null = null,
  maxQty = "1",
): ProductRow => ({ key: productRowKey++, product, maxQty });

export type PromoFormValues = {
  userMaxClaim: string;
  isFreeClaim: boolean;
  claimPointCost: string;
  name: string;
  goal: CreatePromoRequest["goal"] | "";
  // Kosong selama belum dipilih; wajib dipilih di form
  promoType: PromoType | "";
  termsConditions: string;
  startDate: string; // YYYY-MM-DD (input date)
  endDate: string; // YYYY-MM-DD, kosong = tanpa batas
  discountValue: string;
  totalMin: string;
  productRows: ProductRow[];
  rewardProductCondition: "condition_or" | "condition_and";
  applyToOptionSet: boolean;
  ownerLocation: SelectedLocation | null;
  validLocation: LocationSelection;
  excludeLocationIds: number[];
  isOrderTypeEnabled: boolean;
  orderTypeIds: number[];
  usePromoCode: boolean;
  promoCodeUsageType: PromoCodeUsageType;
  promoCodeSource: string;
  promoCodeCount: string;
};

export const emptyPromoFormValues = (): PromoFormValues => ({
  userMaxClaim: "1",
  isFreeClaim: true,
  claimPointCost: "0",
  name: "",
  goal: "",
  promoType: "",
  termsConditions: "",
  startDate: "",
  endDate: "",
  discountValue: "",
  totalMin: "",
  productRows: [createProductRow()],
  rewardProductCondition: "condition_or",
  applyToOptionSet: true,
  ownerLocation: null,
  validLocation: { mode: "locations", selectAll: false, ids: [] },
  excludeLocationIds: [],
  isOrderTypeEnabled: true,
  orderTypeIds: [],
  usePromoCode: true,
  promoCodeUsageType: "single",
  promoCodeSource: "random",
  promoCodeCount: "",
});

// <input type="date"> "YYYY-MM-DD" → format backend "DD/MM/YYYY"
const toPromoDate = (value: string) => {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
};

// Nilai form → payload create promo (sesuai createPromoSchema di backend)
export const buildPromoPayload = (
  values: PromoFormValues,
): CreatePromoRequest => {
  if (!values.promoType) throw new Error("Pilih kategori promo.");
  const isGroupMode = values.validLocation.mode === "groups";
  const { selectAll, ids } = values.validLocation;
  const products = values.productRows.flatMap((row) =>
    row.product ? [{ ...row.product, maxQty: row.maxQty }] : [],
  );
  const isBirthdayTreat = values.promoType === "birthday_promo";

  const isGeneral = values.promoType === "general_promo";
  const payload: CreatePromoRequest = {
    ...(isGeneral && { user_max_claim: Number(values.userMaxClaim), is_free_claim: values.isFreeClaim, claim_point_cost: Number(values.claimPointCost) }),
    channel: "pos",
    name: values.name.trim(),
    goal: values.goal as CreatePromoRequest["goal"],
    customer_allowed_dine_in: false,
    customer_allowed_online_ordering: false,
    ...(isBirthdayTreat && { applicable_for_ssk: false }),
    applicable_for_loyalty: false,
    start_date: toPromoDate(values.startDate),
    end_date: values.endDate ? toPromoDate(values.endDate) : null,
    subdize_promo_subject_mdr: false,
    is_select_all_location: !isGroupMode && selectAll,
    location_type: "outlet",
    location_ids: !isGroupMode && !selectAll ? ids : [],
    exclude_location_ids:
      !isGroupMode && selectAll ? values.excludeLocationIds : [],
    is_select_all_location_group: isGroupMode && selectAll,
    location_group_ids: isGroupMode && !selectAll ? ids : [],
    exclude_location_group_ids: [],
    // Divalidasi di form; 0 hanya terjadi pada nilai awal edit yang tidak terbaca
    owner_location_id: values.ownerLocation?.id ?? 0,
    promo_type: values.promoType as PromoType,
    terms_conditions: values.termsConditions.trim(),
    promo_schedules: null,
    promo_rule_attributes: {
      order_type_ids: values.isOrderTypeEnabled ? values.orderTypeIds : [],
      member_only: false,
      ...(isBirthdayTreat && {
        applicable_for_new_member: false,
        customer_categories: [],
        bin_promo_codes: [],
        product_min_quantity: [],
        product_category_min_quantity: [],
        required_purchase_products: [],
        required_purchase_product_categories: [],
        total_min_exclude_categories_ids: [],
        user_target: null,
        maximum_qty_applied_to_product_categories: [],
        exclude_product_ids: [],
        exclude_product_category_ids: [],
        promotion_code_uploaded_file: null,
      }),
      payment_type_ids: [],
      product_ids: [],
      product_condition: null,
      product_category_ids: [],
      product_category_condition: null,
      total_min: isBirthdayTreat ? values.totalMin : isGeneral && values.totalMin.trim() ? Number(values.totalMin) : null,
      maximum_redemption: null,
      maximum_redemption_user: null,
      // Max Qty per Order pada specific products disimpan di rule ini.
      maximum_qty_applied_to_products: products.map((product) => ({
        id: product.id,
        name: product.name,
        maximum_purchase: Number(product.maxQty),
      })),
      use_promotion_code: values.usePromoCode,
      ...(values.usePromoCode && {
        promotion_code_usage_type: values.promoCodeUsageType,
        promotion_code_source: values.promoCodeSource,
        promotion_code_number_of_generated_code: values.promoCodeCount,
        // Single use: setiap kode hanya bisa dipakai sekali
        promotion_code_maximum_usage: 1,
      }),
    },
    promo_reward_attributes: {
      template: isBirthdayTreat ? "get_product" : "discount_percentage",
      ...(isBirthdayTreat && {
        get_product_type: "reward_product",
        reward_product_condition: values.rewardProductCondition,
      }),
      get_product_allow_multiple: false,
      ...(!isBirthdayTreat && {
        discount_is_percentage: true,
        discount_amount: values.discountValue,
        discount_maximum: null,
        // Seluruh biaya diskon ditanggung internal (mengikuti payload_promo.json)
        discount_external_cost: "0",
        discount_in_house_cost: "100",
      }),
      get_product_ids: products.map((product) => product.id),
      get_product_category_ids: [],
      reward_products: products.map((product) => ({
        product_id: product.id,
        category_id: null,
        quantity: "1",
      })),
      free_of_charge: false,
      apply_to_option_set: isBirthdayTreat ? true : values.applyToOptionSet,
    },
  };
  if (isGeneral) {
    const rule = payload.promo_rule_attributes;
    delete rule.product_ids;
    delete rule.product_condition;
    delete rule.product_category_ids;
    delete rule.product_category_condition;
    delete rule.maximum_qty_applied_to_products;
    const reward = payload.promo_reward_attributes;
    delete reward.get_product_ids;
    delete reward.get_product_category_ids;
    delete reward.reward_products;
  }
  return payload;
};

export const validateGeneralPromo = (values: PromoFormValues): string | null => {
  if (values.promoType !== "general_promo") return null;
  if (!Number.isSafeInteger(Number(values.userMaxClaim)) || Number(values.userMaxClaim) <= 0)
    return "Batas klaim harus berupa bilangan bulat positif.";
  if (values.totalMin.trim() && (!Number.isFinite(Number(values.totalMin)) || Number(values.totalMin) < 0))
    return "Minimum pembelian harus 0 atau lebih, atau dikosongkan.";
  const price = Number(values.claimPointCost);
  if (!Number.isSafeInteger(price) || price < 0 || (!values.isFreeClaim && price <= 0))
    return "Biaya klaim berbayar harus berupa bilangan bulat positif.";
  const discount = Number(values.discountValue);
  if (!Number.isFinite(discount) || discount <= 0 || discount > 100)
    return "Diskon harus lebih dari 0 dan maksimal 100%.";
  return null;
};

const isChanged = (next: unknown, prev: unknown) =>
  JSON.stringify(next) !== JSON.stringify(prev);

// Hanya field yang berubah dari nilai awal → payload PATCH. Field yang tidak
// tersimpan lengkap di DB lokal (mis. produk tanpa max qty) tidak ikut
// tertimpa selama user tidak mengubahnya.
export const diffPromoPayload = (
  next: CreatePromoRequest,
  prev: CreatePromoRequest,
): UpdatePromoRequest => {
  const result: Record<string, unknown> = {};

  for (const key of Object.keys(next) as (keyof CreatePromoRequest)[]) {
    if (key === "promo_rule_attributes" || key === "promo_reward_attributes") {
      const nextAttributes = next[key] as Record<string, unknown>;
      const prevAttributes = prev[key] as Record<string, unknown>;
      const changed = Object.fromEntries(
        Object.entries(nextAttributes).filter(([attribute, value]) =>
          isChanged(value, prevAttributes[attribute]),
        ),
      );
      if (Object.keys(changed).length) result[key] = changed;
    } else if (isChanged(next[key], prev[key])) {
      result[key] = next[key];
    }
  }

  return result as UpdatePromoRequest;
};
