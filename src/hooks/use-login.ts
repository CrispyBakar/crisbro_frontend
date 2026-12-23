import { resetSession, clearPrivateSession } from "@/lib/session";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  completeCustomerDeviceLogin,
  loginAdmin,
  loginCustomer,
  logout,
} from "@/services/auth";
import type {
  AdminLoginPayload,
  CompleteDeviceLoginPayload,
  CustomerLoginPayload,
} from "@/services/auth";
import { disablePush } from "@/lib/push";

interface UseLoginProps {
  setError?: (value: string) => void;
}

export const useLogin = ({ setError }: UseLoginProps) => {
  return useMutation({
    mutationFn: async (payload: AdminLoginPayload) => { await resetSession(); return loginAdmin(payload); },
    onError: (error) => {
      setError?.(error.message as string);
      if (import.meta.env.DEV) console.debug("API operation failed");
    },
  });
};

export const useCustomerLogin = () => {
  return useMutation({
    mutationFn: async (payload: CustomerLoginPayload) => {
      await resetSession();
      const data = await loginCustomer(payload);

      if (data.requires_device_verification) {
        return data;
      }

      // Akun yang nomornya belum diverifikasi juga berstatus inactive, tapi itu
      // ditangani lewat popup aktivasi. Yang ditolak di sini hanya akun yang
      // sudah terverifikasi lalu dinonaktifkan.
      if (data.user.phone_verified && data.user.status === "inactive") {
        // Backend tetap membuat sesi untuk akun nonaktif, jadi dicabut lagi
        await logout().catch(() => undefined);
        throw new Error(
          "Akun kamu sedang tidak aktif. Hubungi admin Crisbar untuk mengaktifkannya kembali.",
        );
      }

      return data;
    },
  });
};

export const useCompleteDeviceLogin = () => {
  return useMutation({
    mutationFn: async (payload: CompleteDeviceLoginPayload) => {
      const data = await completeCustomerDeviceLogin(payload);

      if (
        data.status === "completed" &&
        data.user.phone_verified &&
        data.user.status === "inactive"
      ) {
        await logout().catch(() => undefined);
        throw new Error(
          "Akun kamu sedang tidak aktif. Hubungi admin Crisbar untuk mengaktifkannya kembali.",
        );
      }

      return data;
    },
  });
};

export const useCustomerLogout = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      await disablePush().catch(() => undefined);
      await logout();
    },
    // Sesi dikosongkan, lalu CustomerRoute mengarahkan ke halaman login
    onSuccess: async () => {
      await clearPrivateSession();
      queryClient.setQueryData(["auth", "profile"], null);
      queryClient.invalidateQueries({ queryKey: ["push", "status"] });
    },
  });
};
