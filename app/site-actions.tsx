import { ArrowRight } from "lucide-react";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Appearance = { variant?: "primary" | "secondary" };

// Magic UI Interactive Hover Button, keeping a single accessible label for links and buttons.
function ActionContent({ children }: { children: ReactNode }) {
  return <><span className="action-ink" aria-hidden="true" />
    <span className="action-label">{children}</span><ArrowRight className="action-direction" aria-hidden="true" size={16} /></>;
}

export function ActionLink({ variant = "primary", className = "", children, ...props }: ComponentProps<typeof Link> & Appearance) {
  const styleClass = `site-action site-action-${variant} ${className}`;
  if (typeof props.href === "string" && props.href.startsWith("#")) {
    const { href, ...anchor } = props;
    return <a {...anchor} href={href} className={styleClass}><ActionContent>{children}</ActionContent></a>;
  }
  return <Link {...props} className={styleClass}><ActionContent>{children}</ActionContent></Link>;
}

export function ActionButton({ variant = "primary", className = "", type = "button", children, ...props }: ComponentProps<"button"> & Appearance) {
  return <button {...props} type={type} className={`site-action site-action-${variant} ${className}`}>
    <ActionContent>{children}</ActionContent>
  </button>;
}
