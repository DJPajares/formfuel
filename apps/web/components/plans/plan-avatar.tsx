import { UserRound } from "lucide-react";
import { cn } from "cn";
import { initialsOf } from "@/components/profile-card";

// Token colors only, so both themes keep their contrast.
const TONES = [
  "bg-set-working/20 text-set-working",
  "bg-success/20 text-success",
  "bg-warning/20 text-warning",
  "bg-pr/20 text-pr",
  "bg-primary/15 text-primary",
] as const;

function toneFor(id: string): string {
  let hash = 0;
  for (const char of id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return TONES[hash % TONES.length] ?? TONES[0];
}

/** A person's monogram: the coach (in solo mode) gets the brand fill and a ring. */
export function PlanAvatar({
  id,
  name,
  isSelf,
  className,
}: {
  id: string;
  name: string;
  isSelf: boolean;
  className?: string;
}) {
  const initials = initialsOf(name);
  return (
    <span
      aria-hidden="true"
      className={cn(
        "border-card flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-xs font-bold",
        isSelf
          ? "bg-primary text-primary-foreground ring-primary ring-offset-card ring-2 ring-offset-1"
          : toneFor(id),
        className,
      )}
    >
      {initials || <UserRound className="size-4" />}
    </span>
  );
}
