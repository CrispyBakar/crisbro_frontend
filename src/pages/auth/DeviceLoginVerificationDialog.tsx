import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, ShieldCheck, X } from "lucide-react";
import { useCompleteDeviceLogin } from "@/hooks/use-login";
import type { CustomerLoginChallenge, CustomerUser } from "@/services/auth";
import ActivationMessage from "./ActivationMessage";
import { FormAlert } from "./AuthFormParts";

type DeviceLoginVerificationDialogProps = {
  challenge: CustomerLoginChallenge;
  onVerified: (user: CustomerUser) => void;
  onClose: () => void;
};

const POLL_INTERVAL_MS = 3000;

const secondaryButtonClass =
  "flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full border border-chocolate/20 bg-white text-base font-bold text-chocolate transition-colors hover:bg-chocolate/5 disabled:cursor-not-allowed disabled:opacity-60";

// Muncul saat login dari perangkat baru sementara masih ada sesi aktif di perangkat lain
const DeviceLoginVerificationDialog = ({
  challenge,
  onVerified,
  onClose,
}: DeviceLoginVerificationDialogProps) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef<boolean>(false);
  const completedRef = useRef<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [statusMessage, setStatusMessage] = useState<string>("");

  const { mutateAsync: completeLogin, isPending } = useCompleteDeviceLogin();

  const checkStatus = useCallback(
    async (manual = false) => {
      if (inFlightRef.current || completedRef.current) return;
      if (Date.parse(challenge.expires_at) <= Date.now()) {
        setErrorMessage(
          "Waktu verifikasi login sudah habis. Silakan tutup dan login ulang.",
        );
        return;
      }

      inFlightRef.current = true;
      if (manual) {
        setErrorMessage("");
        setStatusMessage("");
      }

      try {
        const result = await completeLogin({
          challenge_id: challenge.challenge_id,
          challenge_secret: challenge.challenge_secret,
        });

        if (result.status === "completed") {
          completedRef.current = true;
          onVerified(result.user);
          return;
        }

        if (manual) {
          setStatusMessage(
            "Konfirmasi WhatsApp belum diterima. Pastikan pesan sudah terkirim tanpa diubah.",
          );
        }
      } catch (error) {
        completedRef.current = true;
        setErrorMessage(
          error instanceof Error
            ? error.message
            : "Verifikasi login gagal atau kedaluwarsa. Silakan login ulang.",
        );
      } finally {
        inFlightRef.current = false;
      }
    },
    [
      challenge.challenge_id,
      challenge.challenge_secret,
      challenge.expires_at,
      completeLogin,
      onVerified,
    ],
  );

  useEffect(() => {
    panelRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      void checkStatus(false);
    }, POLL_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void checkStatus(false);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [checkStatus]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="device-login-verification-title"
        tabIndex={-1}
        className="relative max-h-full w-full max-w-sm overflow-y-auto rounded-xl bg-white px-6 pt-8 pb-6 text-center outline-none"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup"
          className="absolute top-3 right-3 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-muted transition-colors hover:bg-chocolate/5"
        >
          <X size={20} />
        </button>

        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-sunshine-yellow text-chocolate">
          <ShieldCheck size={26} />
        </span>
        <h2
          id="device-login-verification-title"
          className="mt-4 text-xl font-extrabold leading-tight text-chocolate"
        >
          Konfirmasi perangkat baru
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Akun kamu masih aktif di perangkat lain. Kirim pesan di bawah ini
          lewat WhatsApp tanpa mengubah isinya untuk mengeluarkan perangkat lama
          dan melanjutkan login.
        </p>

        {errorMessage ? (
          <div className="mt-5 flex flex-col gap-4 text-left">
            <FormAlert message={errorMessage} />
            <button
              type="button"
              onClick={onClose}
              className={secondaryButtonClass}
            >
              Kembali ke login
            </button>
          </div>
        ) : (
          <>
            <ActivationMessage
              text={challenge.text}
              expiresAt={challenge.expires_at}
              sendLabel="Konfirmasi via WhatsApp"
              className="mt-5 gap-4"
            />
            <button
              type="button"
              onClick={() => void checkStatus(true)}
              disabled={isPending}
              className={`mt-3 ${secondaryButtonClass}`}
            >
              {isPending && (
                <LoaderCircle size={18} className="animate-spin" />
              )}
              {isPending ? "Memeriksa konfirmasi..." : "Saya sudah kirim pesan"}
            </button>
            {statusMessage && (
              <p role="status" className="mt-3 text-xs text-muted">
                {statusMessage}
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default DeviceLoginVerificationDialog;
