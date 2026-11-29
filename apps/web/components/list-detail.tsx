import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * List and detail (PRD §4.4): side by side on tablet and desktop, and a pushed screen on phone.
 * Both panes stay mounted and CSS picks what shows, so resizing or rotating keeps their state.
 *
 * Pass `detail` when an item is selected (usually from the route); otherwise `emptyDetail` fills
 * the detail pane on tablet and desktop.
 */
export function ListDetail({
  list,
  detail,
  emptyDetail,
}: {
  list: ReactNode;
  detail?: ReactNode;
  emptyDetail: ReactNode;
}) {
  const selected = detail !== undefined;
  return (
    <div className="flex min-h-0 flex-1 md:gap-6">
      <section
        className={cn(
          "min-w-0 flex-1 md:max-w-xs md:flex-none md:basis-72 lg:max-w-sm lg:basis-80",
          selected && "hidden md:block",
        )}
      >
        {list}
      </section>
      <section className={cn("min-w-0 flex-1", !selected && "hidden md:block")}>
        {selected ? detail : emptyDetail}
      </section>
    </div>
  );
}

/** The detail pane's heading, with a back link that only phones need. */
export function DetailHeader({
  title,
  backHref,
  backLabel,
}: {
  title: string;
  backHref: string;
  backLabel: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <Link
        href={backHref}
        className={buttonVariants({
          variant: "ghost",
          size: "icon",
          className: "size-11 md:hidden",
        })}
        aria-label={backLabel}
      >
        <ArrowLeft className="size-5" aria-hidden="true" />
      </Link>
      <h2 className="text-xl font-semibold">{title}</h2>
    </div>
  );
}
