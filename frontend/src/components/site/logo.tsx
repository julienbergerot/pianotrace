import { cn } from "@/lib/utils";

/** Monogramme : trois touches dont une "allumée", sur une barre de feutre. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn("shrink-0", className)} aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="8" fill="#1c1814" stroke="rgba(255,240,220,0.12)" />
      <rect x="6" y="9" width="5.4" height="15" rx="1.4" fill="#f3eee2" />
      <rect x="13.3" y="9" width="5.4" height="15" rx="1.4" fill="#e9b55a" />
      <rect x="20.6" y="9" width="5.4" height="15" rx="1.4" fill="#f3eee2" />
      <rect x="10" y="9" width="3.4" height="9" rx="1" fill="#16130f" />
      <rect x="18.6" y="9" width="3.4" height="9" rx="1" fill="#16130f" />
      <rect x="6" y="7" width="20" height="2" rx="1" fill="#8e2a25" />
    </svg>
  );
}
