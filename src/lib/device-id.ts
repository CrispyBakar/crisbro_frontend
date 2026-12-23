const DEVICE_ID_STORAGE_KEY = "crisbro_device_id";

let memoryFallbackDeviceId: string | null = null;

function generateDeviceId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }

  // Fallback untuk browser lama tanpa crypto.randomUUID
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

// ID perangkat stabil per browser untuk mendeteksi login dari perangkat lain
export function getDeviceId(): string {
  try {
    const existing = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.trim() !== "") {
      return existing;
    }

    const created = generateDeviceId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
    return created;
  } catch {
    if (!memoryFallbackDeviceId) {
      memoryFallbackDeviceId = generateDeviceId();
    }
    return memoryFallbackDeviceId;
  }
}
