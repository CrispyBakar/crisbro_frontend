import { queryClient } from "./query-client";
let controller = new AbortController();
let generation = 0;
let invalid = false;
let clearing: Promise<void> | null = null;
export const sessionSnapshot = () => ({ signal: controller.signal, generation, invalid, authenticated: Boolean(queryClient.getQueryData(["auth", "profile"]) || queryClient.getQueryData(["auth", "me"])) });
export const clearPrivateSession = async () => {
  generation++;
  controller.abort();
  controller = new AbortController();
  await queryClient.cancelQueries();
  queryClient.clear();
};
export const beginSession = async () => {
  await clearPrivateSession();
  invalid = false;
};
export const revokeSession = (inactive: boolean) => {
  if (clearing) return clearing;
  invalid = true;
  clearing = (async () => {
    await clearPrivateSession();
    queryClient.setQueryData(["auth", "me"], null);
    queryClient.setQueryData(["auth", "profile"], null);
    const path = window.location.pathname;
    const login = path.startsWith("/admin") ? "/admin/login" : "/login";
    const reason = inactive ? "inactive" : "expired";
    if (path !== login && path !== "/register" && path !== "/reset-password" && path !== "/forgot-password") {
      window.location.replace(`${login}?session=${reason}`);
    }
  })();
  return clearing;
};
export const resetSession = async () => {
  clearing = null;
  await beginSession();
};
