import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "surface" | "ghost" | "dashed" | "danger";
type Size = "xs" | "sm" | "md" | "lg";

export interface BrutalButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  fullWidth?: boolean;
}

const VARIANT_CLASSES: Record<Variant, string> = {
  primary:
    "bg-primary hover:bg-primary-hover text-white border-foreground shadow-brutal hover:-translate-y-1 hover:shadow-brutal-lg active:translate-y-1 active:shadow-none disabled:bg-foreground/30 disabled:shadow-none disabled:border-foreground/30 disabled:hover:translate-y-0",
  secondary:
    "bg-secondary hover:bg-secondary/80 text-foreground border-foreground shadow-brutal hover:-translate-y-1 hover:shadow-brutal-lg active:translate-y-1 active:shadow-none",
  surface:
    "bg-surface text-foreground border-foreground shadow-brutal-sm hover:translate-y-px hover:shadow-brutal-xs active:translate-y-1 active:shadow-none",
  ghost:
    "bg-surface text-foreground/70 hover:text-foreground border-transparent hover:border-foreground hover:-translate-y-0.5 hover:shadow-brutal active:translate-y-0 active:shadow-none",
  dashed:
    "bg-foreground/10 hover:bg-foreground/20 border-dashed border-foreground/50 hover:border-foreground text-foreground/80",
  danger:
    "bg-rose-600 hover:bg-rose-700 text-white border-foreground shadow-brutal-sm hover:translate-y-px hover:shadow-brutal-xs active:translate-y-1 active:shadow-none",
};

const SIZE_CLASSES: Record<Size, string> = {
  xs: "text-xs font-bold border-2 px-3 py-1.5 rounded-lg gap-1.5",
  sm: "text-sm font-bold border-2 px-3.5 py-2 rounded-xl gap-2",
  md: "text-sm font-black border-2 px-4 py-2.5 rounded-xl gap-2",
  lg: "text-lg font-black border-4 px-4 py-4 rounded-xl gap-2",
};

export function BrutalButton({
  variant = "primary",
  size = "md",
  fullWidth = false,
  className = "",
  type = "button",
  ...props
}: BrutalButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? "w-full" : ""} ${className}`}
      {...props}
    />
  );
}
