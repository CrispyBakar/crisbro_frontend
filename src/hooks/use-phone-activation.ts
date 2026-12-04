import { useRef, useState } from "react";
import { ApiSecurityError } from "@/lib/api-security";
import { useExpiryCountdown } from "./use-countdown";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getCustomerProfile, requestActivationText } from "@/services/auth";

export const useActivationText = () => {
  const lock = useRef(false);
  const [retryAt, setRetryAt] = useState<string | null>(null);
  const retrySeconds = useExpiryCountdown(retryAt);
  const mutation = useMutation({
    mutationFn: requestActivationText,
    retry: false,
    onError: (error) => {
      if (error instanceof ApiSecurityError && error.status === 429 && error.retryAfter !== undefined)
        setRetryAt(new Date(Date.now() + error.retryAfter * 1000).toISOString());
    },
  });
  const generate = () => {
    if (lock.current || retrySeconds > 0) return;
    lock.current = true;
    mutation.reset();
    mutation.mutateAsync().catch(() => undefined).finally(() => { lock.current = false; });
  };
  return { ...mutation, mutate: generate, retrySeconds };
};

// Cek ulang ke /profile, yang baru bisa diakses setelah nomor terverifikasi
export const useConfirmActivation = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const user = await getCustomerProfile();
      if (!user) {
        throw new Error(
          "Nomor kamu belum terverifikasi. Kirim pesan aktivasinya dulu, lalu coba lagi.",
        );
      }
      return user;
    },
    onSuccess: (user) => {
      queryClient.setQueryData(["auth", "profile"], user);
    },
  });
};
