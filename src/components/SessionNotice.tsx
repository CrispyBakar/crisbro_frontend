import { useSearchParams } from "react-router";
export default function SessionNotice() {
  const [params] = useSearchParams();
  const reason = params.get("session");
  if (reason !== "inactive" && reason !== "expired") return null;
  return <p role="status" className="my-4 rounded-xl bg-berry-red/10 p-3 text-sm text-berry-red">{reason === "inactive" ? "Akun kamu dinonaktifkan. Hubungi admin Crisbar untuk bantuan." : "Sesi kamu berakhir atau dicabut. Silakan login kembali."}</p>;
}
