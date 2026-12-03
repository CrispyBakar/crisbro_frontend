import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCustomerProfile } from "./use-customer-profile";
import { claimGeneralPromo, getGeneralPromos } from "@/services/general-promos";

export const useGeneralPromos = (page: number) => {
  const { data: user } = useCustomerProfile();
  return useQuery({
    queryKey: ["general-promos", user?.user_id, page],
    queryFn: () => getGeneralPromos({ page }),
    enabled: Boolean(user?.user_id),
    staleTime: 30_000,
  });
};
export const useClaimGeneralPromo = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: claimGeneralPromo,
    retry: false,
    onSettled: async () => {
      await Promise.all([
        ["general-promos"], ["vouchers"], ["auth", "profile"],
        ["point-history", "me"], ["loyalty-products"],
      ].map(queryKey => client.invalidateQueries({ queryKey })));
    },
  });
};
