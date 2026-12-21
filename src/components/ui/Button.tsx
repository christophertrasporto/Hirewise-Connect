import Link from "next/link";
import { cn } from "@/lib/cn";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "dark" | "outline" | "ghost" | "white";
type Size = "sm" | "md" | "lg";

/** Hirewise Academy buttons: 10px corners, flat fills, deep teal for the main action. */
const base =
  "inline-flex items-center justify-center gap-2 rounded-[10px] font-semibold whitespace-nowrap transition-all duration-200 select-none disabled:opacity-60 disabled:pointer-events-none active:scale-[0.98]";

const variants: Record<Variant, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700",
  dark: "bg-brand-700 text-white hover:bg-brand-800",
  outline: "border border-ink-200 bg-white text-ink-900 hover:bg-ink-50",
  ghost: "text-ink-700 hover:bg-ink-100 hover:text-ink-900",
  white: "bg-white text-ink-900 hover:bg-ink-50 shadow-soft",
};

const sizes: Record<Size, string> = {
  sm: "h-9 px-4 text-[13px]",
  md: "h-11 px-5 text-sm",
  lg: "h-12 px-6 text-[15px]",
};

type CommonProps = {
  variant?: Variant;
  size?: Size;
  className?: string;
  children: ReactNode;
};

type ButtonProps = CommonProps & ComponentProps<"button"> & { href?: undefined };
type LinkProps = CommonProps & Omit<ComponentProps<typeof Link>, "className"> & { href: string; external?: undefined };
/** A plain link that leaves the site (a partner course): a normal anchor in a new tab, marked as an affiliate link. */
type ExternalProps = CommonProps & { href: string; external: true };

export function Button(props: ButtonProps | LinkProps | ExternalProps) {
  const { variant = "primary", size = "md", className, children } = props;
  const cls = cn(base, variants[variant], sizes[size], className);
  if ("external" in props && props.external) {
    return (
      <a className={cls} href={props.href} target="_blank" rel="sponsored nofollow noopener">
        {children}
      </a>
    );
  }
  if ("href" in props && props.href) {
    const { variant: _v, size: _s, className: _c, children: _ch, ...rest } = props as LinkProps;
    return (
      <Link className={cls} {...rest}>
        {children}
      </Link>
    );
  }
  const { variant: _v, size: _s, className: _c, children: _ch, ...rest } = props as ButtonProps;
  return (
    <button className={cls} {...rest}>
      {children}
    </button>
  );
}
