import { useRef, useState } from "react";
import { Link } from "react-router";
import { TicketPercent } from "lucide-react";
import ConfirmDialog from "@/components/ConfirmDialog";
import LoadingCircle from "@/components/LoadingCircle";
import StateMessage from "@/components/StateMessage";
import VoucherOutlets from "@/components/VoucherOutlets";
import { useCustomerProfile } from "@/hooks/use-customer-profile";
import { useGeneralPromos, useClaimGeneralPromo } from "@/hooks/use-general-promos";
import { GeneralClaimError, type GeneralPromo } from "@/services/general-promos";
import { formatShortCalendarDate } from "@/lib/date";

const buttonClass = "rounded-full bg-berry-red px-5 py-3 text-sm font-bold text-white disabled:opacity-50 disabled:cursor-not-allowed";

export default function ClaimVoucherList({ freeOnly = true }: { freeOnly?: boolean } = {}) {
  const [page, setPage] = useState(1);
  const promos = useGeneralPromos(page);
  const claim = useClaimGeneralPromo();
  const { data: user } = useCustomerProfile();
  const [selected, setSelected] = useState<GeneralPromo | null>(null);
  // Synchronous lock also blocks clicks before React renders the pending state.
  const submitting = useRef(false);
  const [checking, setChecking] = useState(false);
  const [preflightError, setPreflightError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const busy = checking || claim.isPending;
  const visiblePromos = (promos.data?.data ?? []).filter(promo => !freeOnly || promo.is_free_claim === true);
  const copyVoucher = async () => {
    if (!claim.data) return;
    try { await navigator.clipboard.writeText(claim.data.promo_code); setCopied(true); }
    catch { setCopied(false); }
  };
  const uncertain = claim.error instanceof GeneralClaimError && claim.error.uncertain;

  const submit = async (promo: GeneralPromo) => {
    if (submitting.current || claim.isPending || uncertain || !promo.can_claim || promo.remaining_claims <= 0) return;
    if (freeOnly && (!promo.is_free_claim || promo.points_required !== 0)) return;
    submitting.current = true;
    setPreflightError(null);
    setCopied(false);
    try {
      if (freeOnly) {
        setChecking(true);
        const latest = await promos.refetch();
        if (latest.isError || !latest.data) {
          setPreflightError("Konfigurasi terbaru gagal dimuat. Coba refresh daftar; klaim belum dikirim.");
          return;
        }
        const current = latest.data.data.find(item => item.promo_id === promo.promo_id);
        if (!current || current.is_free_claim !== true || current.points_required !== 0) {
          setPreflightError("Promo sudah berubah atau tidak tersedia untuk klaim gratis. Daftar telah diperbarui.");
          return;
        }
        if (!current.can_claim || current.remaining_claims <= 0) {
          setPreflightError(current.remaining_claims <= 0 ? "Batas klaim promo ini sudah tercapai." : "Voucher belum dapat diklaim saat ini.");
          return;
        }
      }
      await claim.mutateAsync(promo.promo_id);
    } catch {
      // Mutation error is rendered below; never automatically retry a claim.
    } finally {
      setChecking(false);
      setSelected(null);
      submitting.current = false;
    }
  };

  return <div className="flex w-full flex-col">
    <div className="mb-4 mt-1"><h2 className="text-sm font-extrabold text-berry-red">Voucher untukmu</h2><p className="mt-1 text-xs text-muted">Pilih voucher dan klaim langsung untuk belanja berikutnya.</p></div>
    {user && !user.phone_verified && <Link className="mb-4 text-sm font-bold text-berry-red underline" to="/settings/profile">Verifikasi nomor WhatsApp sebelum klaim</Link>}
    {preflightError && <p role="alert" className="mb-4 text-sm text-berry-red">{preflightError}</p>}
    {claim.isSuccess && <section role="status" className="mb-4 rounded-2xl bg-white p-5 text-center">
      <h2 className="font-bold">Voucher berhasil diklaim</h2>
      <p className="my-3 break-all font-mono text-2xl select-all">{claim.data.promo_code}</p>
      <p className="text-sm">Biaya {claim.data.points_spent} poin · Sisa poin {claim.data.remaining_points} · Sisa klaim {claim.data.remaining_claims}</p>
      <button type="button" className={`${buttonClass} mt-3`} onClick={() => { void copyVoucher(); }}>{copied ? "Kode tersalin" : "Salin kode"}</button>
      <Link className="mt-3 block font-bold text-berry-red underline" to={`/vouchers/${claim.data.redeem_transaction_id}`}>Lihat voucher</Link>
      <Link className="mt-2 block underline text-sm" to="/vouchers?tab=mine">Voucher Saya</Link>
    </section>}
    {claim.error && <section role="alert" className="mb-4 rounded-2xl bg-white p-4 text-sm">
      <p>{claim.error.message}</p>
      <Link className="mt-2 block font-bold text-berry-red underline" to="/vouchers?tab=mine">Periksa Voucher Saya</Link>
      {claim.error instanceof GeneralClaimError && claim.error.status === 401 && <Link to="/login" className="block underline">Login kembali</Link>}
      {uncertain && <p className="mt-2">Klaim dikunci di halaman ini. Periksa riwayat, lalu buka kembali halaman promo untuk memuat kuota terbaru.</p>}
    </section>}
    {promos.isPending ? <LoadingCircle className="py-12" /> : promos.isError ? <StateMessage icon={TicketPercent} title="Promo gagal dimuat" description={promos.error.message} actionLabel="Refresh" onAction={() => promos.refetch()} /> : <>
      {!visiblePromos.length && <StateMessage icon={TicketPercent} title={freeOnly ? "Tidak ada promo gratis di halaman ini" : "Belum ada promo"} description={page < promos.data.meta.total_pages ? "Lanjutkan ke halaman berikutnya untuk melihat promo lainnya." : "Cek halaman sebelumnya atau kembali nanti untuk voucher terbaru."} />}
      <div className="space-y-3">{visiblePromos.map(promo => <article key={promo.promo_id} className="overflow-hidden rounded-lg border border-chocolate/10 bg-white shadow-sm">
        <div className="flex min-h-32 items-stretch">
          <div className="relative flex w-20 shrink-0 flex-col items-center justify-center gap-1 border-r-2 border-dashed border-white/60 bg-berry-red px-2 py-4 text-center text-white min-[390px]:w-24">
            <span className="absolute -left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-cream" />
            <TicketPercent size={24} strokeWidth={1.5} aria-hidden="true" />
            <span className="text-[9px] font-bold uppercase tracking-widest">Diskon</span>
            <span className="max-w-full break-words text-2xl font-extrabold leading-none">{promo.promo_reward?.discount_amount ?? "—"}%</span>
            <span className="mt-1 text-[8px] font-semibold uppercase tracking-wide">Voucher Crisbar</span>
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2 p-2.5 min-[390px]:gap-3 min-[390px]:p-3">
            <div className="min-w-0 flex-1">
              <span className="inline-block rounded-sm bg-berry-red/10 px-1.5 py-0.5 text-[9px] font-bold text-berry-red">{promo.points_required === 0 ? "Gratis" : `${promo.points_required.toLocaleString("id-ID")} poin`}</span>
              <h3 className="mt-1 break-words text-sm font-bold leading-snug text-chocolate">{promo.name ?? "Voucher Diskon"}</h3>
              <p className="mt-1 text-[10px] leading-relaxed text-muted">{Number(promo.promo_rule?.total_min) > 0 ? `Min. belanja Rp${Number(promo.promo_rule?.total_min).toLocaleString("id-ID")}` : "Tanpa minimum belanja"}</p>
              <p className="mt-0.5 text-[10px] leading-relaxed text-muted">{promo.end_date ? `Berlaku s/d ${formatShortCalendarDate(promo.end_date)}` : "Tanpa batas akhir"}</p>
              <p className="mt-1 text-[10px] font-semibold text-berry-red">Sisa {promo.remaining_claims} klaim</p>
            </div>
            <div className="w-16 shrink-0 min-[390px]:w-[72px]">
        <button type="button" className="w-full rounded-md bg-berry-red px-2 py-2.5 text-[11px] font-bold leading-tight text-white transition-colors hover:bg-berry-red/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry-red disabled:cursor-not-allowed disabled:bg-input disabled:text-muted" disabled={!promo.can_claim || promo.remaining_claims <= 0 || busy || uncertain || !user?.phone_verified || promos.isFetching || (freeOnly && promo.points_required !== 0)} onClick={() => { claim.reset(); if (!freeOnly && promo.points_required > 0) setSelected(promo); else void submit(promo); }}>
          {busy ? "Memproses…" : promo.remaining_claims === 0 ? "Kuota klaim habis" : !promo.can_claim ? "Voucher belum tersedia" : freeOnly ? "Klaim Gratis" : `Klaim · ${promo.points_required === 0 ? "Gratis" : `${promo.points_required.toLocaleString("id-ID")} poin`}`}
        </button>
            </div>
          </div>
        </div>
        <details className="border-t border-chocolate/5">
          <summary className="cursor-pointer px-3 py-2 text-[10px] font-semibold text-muted focus-visible:outline-2 focus-visible:outline-berry-red">Syarat & detail voucher</summary>
          <div className="space-y-2 px-3 pb-3 text-xs leading-relaxed text-muted">
            <p>{promo.start_date ? `Mulai ${formatShortCalendarDate(promo.start_date)}` : "Berlaku sekarang"}{promo.end_date ? ` sampai ${formatShortCalendarDate(promo.end_date)}` : " · Tanpa batas akhir"}</p>
            <p>{promo.claimed_count > 0 ? "Sudah pernah klaim" : "Belum pernah klaim"} · Diklaim {promo.claimed_count}/{promo.user_max_claim} kali.</p>
            <p>Batas total per customer, termasuk voucher yang sudah dipakai atau kedaluwarsa.</p>
            {Number(promo.promo_rule?.total_min) > 0 && <p>Minimum belanja berlaku saat voucher digunakan, bukan saat klaim.</p>}
            <p className="whitespace-pre-line">{promo.terms_conditions || "Belum ada syarat tambahan."}</p>
            <VoucherOutlets locationIds={promo.location_ids} />
          </div>
        </details>
      </article>)}</div>
      <nav aria-label="Halaman promo" className="my-4 flex items-center justify-between gap-3">
        <button className={buttonClass} disabled={page <= 1 || busy} onClick={() => setPage(p => p - 1)}>Sebelumnya</button>
        <span className="text-sm">{page} / {Math.max(1, promos.data.meta.total_pages)}</span>
        <button className={buttonClass} disabled={page >= promos.data.meta.total_pages || busy} onClick={() => setPage(p => p + 1)}>Berikutnya</button>
      </nav>
    </>}
    {selected && <ConfirmDialog title="Klaim voucher berbayar?" message={`${selected.points_required.toLocaleString("id-ID")} poin akan digunakan untuk ${selected.name}. Biaya mengikuti konfigurasi terbaru saat klaim diproses.`} confirmLabel="Ya, klaim voucher" isPending={claim.isPending} onConfirm={() => { void submit(selected); }} onCancel={() => setSelected(null)} />}
  </div>;
}
