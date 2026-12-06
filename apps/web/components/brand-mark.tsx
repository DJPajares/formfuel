import { cn } from "@/lib/utils";

/**
 * The FormFuel mark: a forward-leaning F whose middle bar is the accent "fuel" bar. Sources and
 * app icons live in docs/brand/logo. Decorative: the app name beside it carries the meaning.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="20 16 60 68" aria-hidden="true" className={cn("h-6 w-auto shrink-0", className)}>
      <g transform="translate(6 0) skewX(-10)">
        <rect x="30" y="18" width="17" height="64" rx="3" className="fill-foreground" />
        <rect x="30" y="18" width="46" height="17" rx="3" className="fill-foreground" />
        <rect x="52" y="43" width="22" height="15" rx="3" className="fill-primary" />
      </g>
    </svg>
  );
}
