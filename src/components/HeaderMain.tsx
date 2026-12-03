import { LoaderCircle } from "lucide-react";
import { useEffect, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useBlocker } from "react-router";

type HeaderMainProps = {
  title: string;
  subtitle: string;
  isLoading?: boolean;
  btnTitle?: string;
  handleAction?: () => void;
};

const HeaderMain = ({
  title,
  subtitle,
  isLoading,
  btnTitle,
  handleAction,
}: HeaderMainProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const loading = Boolean(isLoading);
  const blocker = useBlocker(loading);

  useEffect(() => {
    // Discard attempted navigation instead of replaying it after loading.
    if (blocker.state === "blocked") blocker.reset();
  }, [blocker]);

  useLayoutEffect(() => {
    if (!loading) return;

    const dialog = dialogRef.current;
    const previousOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    const preventUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    // A modal dialog makes the rest of the document inert, including keyboard focus.
    dialog?.showModal();
    document.body.style.overflow = "hidden";
    window.addEventListener("beforeunload", preventUnload);

    return () => {
      dialog?.close();
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("beforeunload", preventUnload);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [loading]);

  return (
    <div className="flex w-full flex-col gap-3 sm:flex-row sm:justify-between sm:items-center">
      {loading && createPortal(
        <dialog
          ref={dialogRef}
          aria-labelledby="header-loading-title"
          aria-describedby="header-loading-description"
          onCancel={(event) => event.preventDefault()}
          className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border-0 bg-white p-8 text-center shadow-xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
        >
          <div role="status" aria-live="polite" className="flex flex-col items-center gap-4">
            <LoaderCircle aria-hidden="true" size={44} className="animate-spin text-orange" />
            <h3 id="header-loading-title" className="font-semibold text-chocolate">
              {btnTitle || "Memproses data"}
            </h3>
            <p id="header-loading-description" className="text-sm text-gray-500">
              Proses sedang berlangsung. Mohon tunggu hingga selesai.
            </p>
          </div>
        </dialog>,
        document.body,
      )}
      <div className="min-w-0">
        <h2 className="text-2xl font-semibold text-chocolate sm:text-3xl">
          {title}
        </h2>
        <span className="text-light text-xs text-gray-500">{subtitle}</span>
      </div>

      <div className={`${btnTitle ? "block" : "hidden"} shrink-0`}>
        <button
          type="button"
          disabled={loading}
          aria-busy={loading}
          onClick={() => handleAction?.()}
          className="flex w-full justify-center py-2 px-8 rounded-3xl bg-orange text-white font-semibold shadow-sm shadow-amber-600 active:bg-orange-500 cursor-pointer"
        >
          {!isLoading ? (
            btnTitle
          ) : (
            <LoaderCircle
              size={20}
              color="white"
              aria-label="Memproses"
              className="animate-spin"
            />
          )}
        </button>
      </div>
    </div>
  );
};

export default HeaderMain;
