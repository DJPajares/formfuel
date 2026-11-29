import { isMuscle } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/**
 * A day's target muscles as labeled pills (PRD §4.1, §8). The label carries the meaning; the
 * muscle color only marks the pills as muscles. Ids outside the vocabulary show as stored.
 */
export function MuscleTags({ tags, className }: { tags: readonly string[]; className?: string }) {
  const t = useTranslations("Muscles");
  const tDay = useTranslations("PlanDay");
  if (tags.length === 0) return null;
  return (
    <ul aria-label={tDay("muscles")} className={cn("flex flex-wrap gap-1.5", className)}>
      {tags.map((tag) => (
        <li
          key={tag}
          className="bg-muscle-primary/15 text-foreground inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-medium"
        >
          <span className="bg-muscle-primary size-2 rounded-full" aria-hidden="true" />
          {isMuscle(tag) ? t(tag) : tag}
        </li>
      ))}
    </ul>
  );
}
