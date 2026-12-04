import {
  useQuery,
  keepPreviousData,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import {
  activatePromo,
  createPromo,
  deactivatePromo,
  generatePromoCodes,
  getPromo,
  getPromos,
  syncPromo,
  updatePromo,
} from "@/services/promo";
import type {
  CreatePromoRequest,
  GetPromosProps,
  ParamGeneratePromoCodes,
  ParamPromoStatus,
  ParamSyncPromo,
  ParamUpdatePromo,
} from "@/services/promo";

export const usePromos = ({
  generalOnly,
  page,
  limit,
  search,
  status,
  sort_by,
  sort_order,
}: GetPromosProps) => {
  return useQuery({
    queryKey: ["promos", { page, limit, search, status, sort_by, sort_order, generalOnly }],
    queryFn: () =>
      getPromos({ page, limit, search, status, sort_by, sort_order, generalOnly }),
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
  });
};

export const usePromo = (promoId: string) => {
  return useQuery({
    queryKey: ["promos", "detail", promoId],
    queryFn: () => getPromo(promoId),
    staleTime: 60_000,
  });
};

export const useCreatePromo = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (request: CreatePromoRequest) => createPromo(request),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["promos"] });
    },
    onError: () => {
      if (import.meta.env.DEV) console.debug("API operation failed");
    },
  });
};

export const useUpdatePromo = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ promo_id, request, generalOnly }: ParamUpdatePromo) =>
      updatePromo({ promo_id, request, generalOnly }),
    onSuccess: async () => {
      // Refresh backend selesai sebelum form ditutup oleh callback submit.
      await queryClient.invalidateQueries({ queryKey: ["promos"] });
    },
    onError: () => {
      if (import.meta.env.DEV) console.debug("API operation failed");
    },
  });
};

export const useActivatePromo = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ promo_id }: ParamPromoStatus) => activatePromo({ promo_id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["promos"] });
    },
    onError: () => {
      if (import.meta.env.DEV) console.debug("API operation failed");
    },
  });
};

export const useDeactivatePromo = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ promo_id }: ParamPromoStatus) =>
      deactivatePromo({ promo_id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["promos"] });
    },
    onError: () => {
      if (import.meta.env.DEV) console.debug("API operation failed");
    },
  });
};

export const useGeneratePromoCodes = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ promo_id, total_code }: ParamGeneratePromoCodes) =>
      generatePromoCodes({ promo_id, total_code }),
    onSuccess: () => {
      // Termasuk ["promos", "detail", id] agar jumlah & daftar kode ikut ter-refresh
      queryClient.invalidateQueries({ queryKey: ["promos"] });
      // Kode baru menambah stok voucher menu redeem
      queryClient.invalidateQueries({ queryKey: ["loyalty-products"] });
    },
    onError: () => {
      if (import.meta.env.DEV) console.debug("API operation failed");
    },
  });
};

export const useSyncPromo = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ runchise_id }: ParamSyncPromo) => syncPromo({ runchise_id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["promos"] });
    },
    onError: () => {
      if (import.meta.env.DEV) console.debug("API operation failed");
    },
  });
};
