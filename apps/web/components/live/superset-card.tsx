"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface SupersetCardMember {
  /** Index of the exercise in the day, for switching to it. */
  index: number;
  /** "A1", "A2"... */
  tag: string;
  name: string;
  /** The exercise shown below the card. */
  shown: boolean;
  /** The set of the current round is logged. */
  doneThisRound: boolean;
  /** This member's set is the one to do now. */
  upNow: boolean;
  /** Its logged sets so far ("22.5 × 10"), in order. */
  logged: string[];
}

/**
 * A superset in live mode (PRD §9.1): its members done back to back as A1, A2..., with what's
 * logged of each, and the rounds done. Tapping a member shows its sets below.
 */
export function SupersetCard({
  letter,
  rest,
  round,
  members,
  rounds,
  onSelectMember,
}: {
  letter: string;
  /** Rest after each round, already worded ("90s"), or null for none. */
  rest: string | null;
  /** Current round, from 0, or null when every round is done. */
  round: number | null;
  members: SupersetCardMember[];
  /** Whether each round is done by every member. */
  rounds: boolean[];
  onSelectMember: (index: number) => void;
}) {
  const t = useTranslations("Live");
  return (
    <section
      aria-labelledby="superset-title"
      className="summary-card flex flex-col gap-2 px-3 pb-3 md:grid md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8 md:px-4 md:pb-4"
    >
      <div className="flex flex-col gap-1 px-1.5">
        <div className="flex items-center justify-between gap-3">
          <h2 id="superset-title" className="text-lg leading-tight font-semibold">
            {t("supersetTitle", { letter })}
          </h2>
          <span className="text-base font-semibold tabular-nums">
            {round === null
              ? t("supersetRoundsDone")
              : t("supersetRound", { number: round + 1, count: rounds.length })}
          </span>
        </div>
        <span aria-hidden="true" className="flex gap-1 py-1">
          {rounds.map((complete, index) => (
            <span
              key={index}
              className={cn(
                "h-1.5 flex-1 rounded-full",
                complete ? "bg-success" : index === round ? "bg-primary/35" : "bg-surface-raised",
              )}
            />
          ))}
        </span>
        <p className="text-muted-foreground text-sm">
          {rest ? t("supersetHintRest", { time: rest }) : t("supersetHintNoRest")}
        </p>
      </div>

      <ol aria-label={t("supersetMembers", { letter })} className="flex flex-col gap-1">
        {members.map((member) => (
          <li key={member.index}>
            <Button
              type="button"
              variant="ghost"
              aria-current={member.shown ? "step" : undefined}
              className={cn(
                "h-auto min-h-12 w-full justify-start gap-3 rounded-2xl px-2 py-2 text-left font-normal whitespace-normal lg:h-auto",
                member.shown && "bg-surface-raised",
              )}
              onClick={() => onSelectMember(member.index)}
            >
              <span
                className={cn(
                  "grid size-9 shrink-0 place-items-center rounded-full text-sm font-bold",
                  member.doneThisRound
                    ? "bg-success/15 text-success"
                    : member.upNow
                      ? "bg-primary text-primary-foreground"
                      : "bg-surface-raised text-muted-foreground",
                )}
              >
                {member.tag}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-base leading-tight font-semibold">{member.name}</span>
                {member.logged.length > 0 && (
                  <span className="text-muted-foreground flex flex-wrap gap-x-3 text-sm tabular-nums">
                    {member.logged.map((value, index) => (
                      <span key={index}>{value}</span>
                    ))}
                  </span>
                )}
              </span>
              {round !== null && member.doneThisRound ? (
                <span className="text-success shrink-0">
                  <Check className="size-5" aria-hidden="true" />
                  <span className="sr-only">{t("supersetDoneThisRound")}</span>
                </span>
              ) : (
                member.upNow && (
                  <span className="text-primary shrink-0 text-sm font-semibold">
                    {t("supersetUpNow")}
                  </span>
                )
              )}
            </Button>
          </li>
        ))}
      </ol>
    </section>
  );
}
