import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

export const OFFICIAL_LOGO_URL =
  "https://res.cloudinary.com/fo84jlyd/image/upload/f_auto,q_auto:best/v1790627553/digivigee/digivigee_logo.png";

export interface LogoProps {
  /**
   * "full" / "image" renders the official horizontal RAASUITE API / DIGIVIGEE logo.
   * "symbol" renders a compact square emblem frame around the logo.
   */
  variant?: "full" | "image" | "symbol";

  /** Preset heights */
  size?: "xs" | "sm" | "md" | "lg" | "xl";

  /** Optional custom className applied to the root container. */
  className?: string;

  /** If true, prioritizes image loading (Next.js Image priority). */
  priority?: boolean;

  /** Optional link destination. If provided, wraps the logo in Next.js Link. */
  href?: string;

  /** Kept for API compatibility. */
  showSubtitle?: boolean;

  /** Force contrast treatment: "dark" (subtle light pill for dark navy backgrounds) or "light". */
  forceMode?: "dark" | "light";
}

const sizeConfig = {
  xs: { icon: 24, bannerWidth: 96, bannerHeight: 24 },
  sm: { icon: 32, bannerWidth: 120, bannerHeight: 30 },
  md: { icon: 38, bannerWidth: 140, bannerHeight: 36 },
  lg: { icon: 46, bannerWidth: 168, bannerHeight: 44 },
  xl: { icon: 56, bannerWidth: 204, bannerHeight: 54 },
} as const;

export function Logo({
  variant = "full",
  size = "md",
  className,
  priority = false,
  href,
  forceMode,
}: LogoProps) {
  const config = sizeConfig[size];

  const surfaceClass =
    forceMode === "dark"
      ? "bg-white/95 px-2 py-1 rounded-lg shadow-xs ring-1 ring-white/20"
      : forceMode === "light"
        ? "bg-transparent"
        : "dark:bg-white/95 dark:px-2 dark:py-1 dark:rounded-lg dark:shadow-xs dark:ring-1 dark:ring-white/20";

  const content =
    variant === "symbol" ? (
      <span
        className={cn(
          "inline-flex shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-xs ring-1 ring-[#002667]/10",
        )}
        style={{ width: config.icon, height: config.icon }}
      >
        <Image
          src={OFFICIAL_LOGO_URL}
          alt="RAASUITE API by DIGIVIGEE"
          width={config.icon}
          height={config.icon}
          priority={priority}
          className="h-full w-full object-contain"
        />
      </span>
    ) : (
      <span className={cn("inline-flex items-center select-none", surfaceClass)}>
        <Image
          src={OFFICIAL_LOGO_URL}
          alt="RAASUITE API by DIGIVIGEE"
          width={config.bannerWidth}
          height={config.bannerHeight}
          priority={priority}
          className="object-contain"
          style={{ height: config.bannerHeight, width: "auto" }}
        />
      </span>
    );

  if (href) {
    return (
      <Link
        href={href}
        className={cn(
          "group inline-flex items-center shrink-0 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl",
          className,
        )}
      >
        {content}
      </Link>
    );
  }

  return (
    <div className={cn("inline-flex items-center shrink-0", className)}>
      {content}
    </div>
  );
}
