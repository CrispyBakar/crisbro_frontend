import { useEffect, useState } from "react";
import { endOfToday, endOfTreatDay } from "@/lib/countdown";
import type { BirthdayTreat } from "@/services/birthday";

// Sisa waktu klaim birthday treat (ms), diperbarui setiap detik.
// Target dihitung dari data treat (birthday_date + treat_year) hasil
// useBirthdayTreatCheck; tanpa treat (mis. masih dimuat) fallback akhir hari ini.
export const useBirthdayTreatCountdown = (treat: BirthdayTreat["treat"]) => {
  const target = treat
    ? endOfTreatDay(treat.birthday_date, treat.treat_year)
    : endOfToday();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  return target - now;
};

// Absolute server expiry; browser sleep/background tabs cannot extend validity.
export const useExpiryCountdown = (expiresAt?: string | null) => {
  const [now, setNow] = useState(() => Date.now());
  const target = expiresAt ? Date.parse(expiresAt) : NaN;
  useEffect(() => {
    if (!Number.isFinite(target) || target <= Date.now()) return;
    const timer = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= target) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [target]);
  return Number.isFinite(target) ? Math.max(0, Math.ceil((target - now) / 1000)) : 0;
};
