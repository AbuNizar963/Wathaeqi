import { cn } from "@/lib/utils";

type BrandMarkProps = {
  size?: "sm" | "md" | "lg";
  className?: string;
  imageClassName?: string;
  showLabel?: boolean;
  compactLabel?: boolean;
};

const sizeClasses = {
  sm: "h-10 w-10 rounded-xl",
  md: "h-11 w-11 rounded-2xl",
  lg: "h-16 w-16 rounded-[1.35rem]",
} as const;

export function BrandMark({
  size = "md",
  className,
  imageClassName,
  showLabel = false,
  compactLabel = false,
}: BrandMarkProps) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <div
        className={cn(
          "brand-mark shrink-0 overflow-hidden border border-white/15 bg-[#0F2A6B] shadow-[0_10px_26px_rgba(9,13,22,0.22)]",
          sizeClasses[size]
        )}
      >
        <img
          src={`${import.meta.env.BASE_URL}assets/icons/icon-192x192.png`}
          alt="رمز وثائقي"
          width={192}
          height={192}
          className={cn("h-full w-full object-contain", imageClassName)}
        />
      </div>
      {showLabel ? (
        <div className="brand-wordmark min-w-0 text-right">
          <p className="flex min-w-0 items-center gap-2 text-[1.05rem] font-bold leading-5 tracking-[-0.04em] text-current">
            <span className="truncate">وثائقي</span>
            <span
              dir="ltr"
              className="shrink-0 text-[9px] font-semibold tracking-[0.12em] text-emerald-600 dark:text-teal-300"
            >
              Wathaeqi
            </span>
          </p>
          {!compactLabel ? (
            <p className="truncate text-[10px] font-medium leading-4 text-current/60">
              أرشيف موثوق - قرار أوضح
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
