import * as React from "react";
import { cn } from "@/lib/utils";

export type StatusTone = "success" | "info" | "warning" | "danger" | "neutral";

const TONE_STYLES: Record<StatusTone, string> = {
  success: "border-emerald-200/90 bg-emerald-50 text-emerald-700",
  info: "border-cyan-200/90 bg-cyan-50 text-cyan-800",
  warning: "border-amber-200/90 bg-amber-50 text-amber-800",
  danger: "border-rose-200/90 bg-rose-50 text-rose-700",
  neutral: "border-slate-200/90 bg-slate-100 text-slate-600",
};

const DOT_STYLES: Record<StatusTone, string> = {
  success: "bg-emerald-500",
  info: "bg-cyan-600",
  warning: "bg-amber-500",
  danger: "bg-rose-500",
  neutral: "bg-slate-400",
};

export function StatusBadge({
  tone = "neutral",
  dot = false,
  pulse = false,
  className,
  children,
}: {
  tone?: StatusTone;
  dot?: boolean;
  pulse?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-4 whitespace-nowrap",
        TONE_STYLES[tone],
        className
      )}
    >
      {dot && (
        <span className="relative flex h-1.5 w-1.5 shrink-0">
          {pulse && (
            <span
              className={cn(
                "absolute inline-flex h-full w-full animate-ping rounded-full opacity-75",
                DOT_STYLES[tone]
              )}
            />
          )}
          <span className={cn("relative inline-flex h-1.5 w-1.5 rounded-full", DOT_STYLES[tone])} />
        </span>
      )}
      {children}
    </span>
  );
}
