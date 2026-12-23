import { useNavigate } from "react-router";
import Draggable from "@/components/Draggable";
import { useBirthdayTreatCheck } from "@/hooks/use-birthday";
import { useBirthdayTreatCountdown } from "@/hooks/use-countdown";
import { formatCountdown } from "@/lib/countdown";

// Badge melayang ulang tahun; countdown dihitung dari data treat
// (useBirthdayTreatCheck). Bisa digeser, tetap di area mobile; tap membuka
// halaman klaim birthday treat.
const BirthdayTreatBadge = () => {
  const navigate = useNavigate();
  const { data: birthdayTreat } = useBirthdayTreatCheck();
  const remaining = useBirthdayTreatCountdown(birthdayTreat?.treat ?? null);

  return (
    <Draggable
      bounds="main"
      placement="middle-left"
      className="z-50"
      onTap={() => navigate("/birthday-treat/claim")}
    >
      <div className="flex flex-col items-center">
        <img
          src="/birthday_treat_popup.png"
          alt="Birthday Treat"
          draggable={false}
          className="pointer-events-none h-24 w-20 object-contain drop-shadow-md"
        />
        <span className="-mt-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-extrabold leading-none text-white shadow tabular-nums">
          {formatCountdown(remaining)}
        </span>
      </div>
    </Draggable>
  );
};

export default BirthdayTreatBadge;
