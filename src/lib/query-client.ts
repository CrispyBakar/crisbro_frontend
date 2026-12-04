import { ApiSecurityError } from "./api-security";
import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: (count, error) => !(error instanceof ApiSecurityError) && count < 1,
      refetchOnWindowFocus: false,
    },
  },
});
