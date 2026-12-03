import { useVoucherDiscount } from "@/hooks/use-voucher-discount";
import ClaimVoucherList from "./ClaimVoucherList";
import { ChevronRight, Ticket } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router";
import CustomerPageHeader from "@/components/CustomerPageHeader";
import FilterPill from "@/components/FilterPill";
import StateMessage from "@/components/StateMessage";
import { usePageTitle } from "@/hooks/use-page-title";
import { useMyVouchers } from "@/hooks/use-redeem-transactions";
import { formatShortDate } from "@/lib/date";
import {
  getVoucherMenu,
  getVoucherName,
  getVoucherState,
  VOUCHER_STATE_LABELS,
} from "@/lib/vouchers";
import type { RedeemedVoucher } from "@/services/redeem-transactions";
import VoucherMenuImage from "./VoucherMenuImage";

// "used" memuat semua voucher yang sudah tidak aktif: terpakai maupun yang
// kodenya dinonaktifkan
type Filter = "active" | "used";

const getVoucherCaption = (voucher: RedeemedVoucher) => {
  const state = getVoucherState(voucher);
  if (state === "inactive") return "Sudah tidak berlaku";
  if (state === "used" && voucher.promo_code.last_usage) {
    return `Dipakai ${formatShortDate(voucher.promo_code.last_usage)}`;
  }
  return `Ditukar ${formatShortDate(voucher.redeemed_at)}`;
};

const VoucherCard = ({ voucher }: { voucher: RedeemedVoucher }) => {
  const { percentage, loading: discountLoading } = useVoucherDiscount(voucher);
  const state = getVoucherState(voucher);
  const isActive = state === "active";
  const isGeneral = voucher.redeemed_type === "general";

  return (
    <article className="overflow-hidden rounded-lg border border-chocolate/10 bg-white shadow-sm">
      <Link
        to={`/vouchers/${voucher.redeem_transaction_id}`}
        className="flex min-h-32 items-stretch focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry-red"
        aria-label={`Detail voucher ${getVoucherName(voucher)}`}
      >
        <div className={`relative flex w-20 shrink-0 flex-col items-center justify-center gap-2 border-r-2 border-dashed border-white/60 px-2 py-4 text-center min-[390px]:w-24 ${isActive ? "bg-berry-red text-white" : "bg-chocolate/45 text-white"}`}>
          <span className="absolute -left-1.5 top-1/2 h-3 w-3 -translate-y-1/2 rounded-full bg-cream" />
          {isGeneral ? <Ticket size={30} strokeWidth={1.5} aria-hidden="true" /> : <VoucherMenuImage
            src={getVoucherMenu(voucher)?.image_url ?? null}
            className={`h-12 w-12 rounded-lg object-cover ${isActive ? "" : "grayscale"}`}
          />}
          {percentage !== null && <span className="text-2xl font-extrabold leading-none">{percentage.toLocaleString("id-ID")}%</span>}
          <span className="text-[9px] font-bold uppercase tracking-wide">{isGeneral ? "Voucher Diskon" : "Voucher Menu"}</span>
          <span className="text-[8px] font-semibold uppercase tracking-wide">Crisbar</span>
        </div>
        <div className="flex min-w-0 flex-1 items-center gap-2 p-2.5 min-[390px]:gap-3 min-[390px]:p-3">
          <div className="min-w-0 flex-1">
            <span className={`inline-block rounded-sm px-1.5 py-0.5 text-[9px] font-bold ${isActive ? "bg-berry-red/10 text-berry-red" : "bg-input text-muted"}`}>{VOUCHER_STATE_LABELS[state]}</span>
            <h3 className="mt-1 break-words text-sm font-bold leading-snug text-chocolate">{getVoucherName(voucher)}</h3>
            {(isGeneral || percentage !== null) && <p className="mt-1 text-xs font-bold text-berry-red">{percentage !== null ? `Diskon ${percentage.toLocaleString("id-ID")}%` : discountLoading ? "Memuat diskon…" : "Informasi diskon belum tersedia"}</p>}
            <p className={`mt-1 break-all font-mono text-xs font-bold tracking-wide ${isActive ? "text-berry-red" : "text-muted line-through"}`}>{voucher.promo_code.code}</p>
            {Number(voucher.promo.promo_rule?.total_min) > 0 && <p className="mt-1 text-[10px] leading-relaxed text-muted">Min. belanja Rp{Number(voucher.promo.promo_rule?.total_min).toLocaleString("id-ID")}</p>}
            <p className="mt-0.5 text-[10px] leading-relaxed text-muted">{getVoucherCaption(voucher)}</p>
            {voucher.promo.end_date && <p className="mt-0.5 text-[10px] leading-relaxed text-muted">Berlaku s/d {formatShortDate(voucher.promo.end_date)}</p>}
            <p className="mt-1 text-[10px] text-muted">Biaya klaim: {voucher.points_spent === 0 ? "Gratis" : `${voucher.points_spent.toLocaleString("id-ID")} poin`}</p>
          </div>
          <span className={`flex w-16 shrink-0 items-center justify-center gap-0.5 rounded-md px-2 py-2.5 text-[11px] font-bold min-[390px]:w-[72px] ${isActive ? "bg-berry-red text-white" : "bg-input text-chocolate"}`}>
            Detail<ChevronRight size={12} aria-hidden="true" />
          </span>
        </div>
      </Link>
    </article>
  );
};

const VoucherListSkeleton = () => {
  return (
    <div
      role="status"
      aria-label="Memuat voucher"
      className="flex animate-pulse flex-col gap-3"
    >
      {[0, 1, 2].map((item) => (
        <div key={item} className="overflow-hidden rounded-lg border border-chocolate/10 bg-white">
          <div className="flex min-h-32 items-center gap-3 pr-3">
            <div className="min-h-32 w-20 shrink-0 self-stretch bg-input min-[390px]:w-24" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="h-3.5 w-3/4 rounded-full bg-input" />
              <div className="h-3.5 w-1/2 rounded-full bg-input" />
              <div className="h-3 w-2/5 rounded-full bg-input" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

const CustomerVouchersPage = () => {

  // Filter disimpan di URL supaya bertahan saat refresh dan tombol back
  const [searchParams, setSearchParams] = useSearchParams();
  const available = searchParams.get("tab") === "available";
  usePageTitle(available ? "Klaim Voucher" : "Voucher Saya");
  const filter: Filter =
    searchParams.get("status") === "terpakai" ? "used" : "active";
  const changeFilter = (next: Filter) => {
    setSearchParams(next === "used" ? { status: "terpakai" } : {}, {
      replace: true,
    });
  };

  const navigate = useNavigate();
  const vouchersQuery = useMyVouchers();

  const renderContent = () => {
    if (vouchersQuery.isPending) {
      return <VoucherListSkeleton />;
    }

    if (vouchersQuery.isError) {
      return (
        <StateMessage
          icon={Ticket}
          title="Voucher gagal dimuat"
          description={vouchersQuery.error.message}
          actionLabel="Coba lagi"
          onAction={() => vouchersQuery.refetch()}
        />
      );
    }

    const vouchers = vouchersQuery.data;

    if (vouchers.length === 0) {
      return (
        <StateMessage
          icon={Ticket}
          title="Belum ada voucher"
          description="Tukar poin kamu dengan menu Crisbar, lalu vouchernya muncul di sini."
          actionLabel="Lihat menu redeem"
          onAction={() => navigate("/redeem")}
        />
      );
    }

    const activeVouchers = vouchers.filter(
      (voucher) => getVoucherState(voucher) === "active",
    );
    const usedVouchers = vouchers.filter(
      (voucher) => getVoucherState(voucher) !== "active",
    );
    const visibleVouchers = filter === "used" ? usedVouchers : activeVouchers;

    return (
      <>
        <div className="flex flex-wrap gap-2">
          <FilterPill
            label="Aktif"
            count={activeVouchers.length}
            active={filter === "active"}
            onClick={() => changeFilter("active")}
          />
          <FilterPill
            label="Terpakai"
            count={usedVouchers.length}
            active={filter === "used"}
            onClick={() => changeFilter("used")}
          />
        </div>

        <div className="mt-5">
          {visibleVouchers.length === 0 ? (
            filter === "active" ? (
              <StateMessage
                icon={Ticket}
                title="Tidak ada voucher aktif"
                description="Semua voucher kamu sudah terpakai. Tukar poin lagi untuk mendapatkan voucher baru."
                actionLabel="Lihat menu redeem"
                onAction={() => navigate("/redeem")}
              />
            ) : (
              <StateMessage
                icon={Ticket}
                title="Belum ada voucher terpakai"
                description="Voucher yang sudah kamu pakai akan muncul di sini."
              />
            )
          ) : (
            <ul className="flex flex-col gap-3">
              {visibleVouchers.map((voucher) => (
                <li key={voucher.redeem_transaction_id}>
                  <VoucherCard voucher={voucher} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </>
    );
  };

  return (
    <div className="flex w-full flex-col px-4 pt-3">
      <CustomerPageHeader title={available ? "Klaim Voucher" : "Voucher Saya"} />
      <nav aria-label="Jenis voucher" className="mt-3 flex gap-2">
        <button type="button" aria-pressed={available} onClick={() => setSearchParams({ tab: "available" })} className={`flex-1 rounded-full px-4 py-3 text-sm font-bold ${available ? "bg-berry-red text-white" : "bg-white text-chocolate"}`}>Klaim Voucher</button>
        <button type="button" aria-pressed={!available} onClick={() => setSearchParams({ tab: "mine" })} className={`flex-1 rounded-full px-4 py-3 text-sm font-bold ${!available ? "bg-berry-red text-white" : "bg-white text-chocolate"}`}>Voucher Saya</button>
      </nav>
      <div className="mt-3" hidden={!available}><ClaimVoucherList /></div>
      <div className="mt-3" hidden={available}>{renderContent()}</div>
    </div>
  );
};

export default CustomerVouchersPage;
