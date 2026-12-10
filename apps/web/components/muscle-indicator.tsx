import { isMuscle, muscleMapDefs, muscleMapFigures } from "@formfuel/shared";
import { useTranslations } from "next-intl";
import { useId, useMemo } from "react";
import { cn } from "@/lib/utils";

/**
 * A day's target muscles as labeled pills (PRD §8). The label carries the meaning; the dot only
 * ties the pill to the diagram. Ids outside the vocabulary show as stored.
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
          className="bg-surface-raised text-foreground inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-base font-medium md:text-sm"
        >
          <span className="bg-muscle-primary size-2 rounded-full" aria-hidden="true" />
          {isMuscle(tag) ? t(tag) : tag}
        </li>
      ))}
    </ul>
  );
}

/**
 * The visual muscle indicator (PRD §4.1, brand README Imagery): a front and back body diagram with
 * the target muscles filled. Decorative, because `MuscleTags` beside it names the same muscles.
 * `texture` adds muscle-fibre lines; use it only where the diagram is drawn about 200 px wide or more.
 */
export function MuscleDiagram({
  tags,
  texture = false,
  className,
}: {
  tags: readonly string[];
  texture?: boolean;
  className?: string;
}) {
  const id = useId();
  const key = tags.join(",");
  const html = useMemo(() => {
    const muscles = key.split(",").filter(isMuscle);
    if (muscles.length === 0) return null;
    const options = { id, texture };
    const [front, back] = muscleMapFigures(muscles, [], "wide", options);
    return muscleMapDefs(options) + front + back;
  }, [id, key, texture]);
  if (html === null) return null;
  return (
    <svg
      viewBox="0 0 400 300"
      aria-hidden="true"
      focusable="false"
      className={cn("muscle-map aspect-[4/3] shrink-0", className)}
      // Static shapes from packages/shared, never user input.
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
