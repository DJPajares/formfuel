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
}

export interface SupersetCardCell {
  key: string;
  /** done: logged; next: the set to do now; todo: later; none: this member has no set here. */
  state: "done" | "next" | "todo" | "none";
  /** The logged values ("22.5 kg × 10"), for a done set. */
  value: string | null;
  onSelect: () => void;
}

/**
 * A superset in live mode (PRD §9.1): its members done back to back as A1, A2..., the round in
 * progress, and a table of rounds by member. Tapping a member or a round's set shows it below.
 */
export function SupersetCard({
  letter,
  rest,
  round,
  roundCount,
  members,
  rounds,
  onSelectMember,
}: {
  letter: string;
  /** Rest after each round, already worded ("90s"), or null for none. */
  rest: string | null;
  /** Current round, from 0, or null when every round is done. */
  round: number | null;
  roundCount: number;
  members: SupersetCardMember[];
  /** One row per round, one cell per member in member order. */
  rounds: { complete: boolean; cells: SupersetCardCell[] }[];
  onSelectMember: (index: number) => void;
}) {
  const t = useTranslations("Live");
  return (
    <section
      aria-labelledby="superset-title"
      className="bg-surface flex flex-col gap-3 rounded-2xl border p-3.5 md:grid md:grid-cols-2 md:gap-x-6 md:p-4"
    >
      <div className="flex items-start justify-between gap-3 md:col-span-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id="superset-title" className="text-lg leading-tight font-bold md:text-xl">
            {t("supersetTitle", { letter })}
          </h2>
          <p className="text-muted-foreground text-sm">
            {rest ? t("supersetHintRest", { time: rest }) : t("supersetHintNoRest")}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span className="text-sm font-bold tabular-nums">
            {round === null
              ? t("supersetRoundsDone")
              : t("supersetRound", { number: round + 1, count: roundCount })}
          </span>
          <span aria-hidden="true" className="flex gap-1">
            {rounds.map((r, index) => (
              <span
                key={index}
                className={cn(
                  "h-1.5 w-4 rounded-full",
                  r.complete ? "bg-success" : index === round ? "bg-primary" : "bg-surface-raised",
                )}
              />
            ))}
          </span>
        </div>
      </div>

      {/* Members on a rail: done back to back, in this order. */}
      <ol
        aria-label={t("supersetMembers", { letter })}
        className="relative flex flex-col md:self-start"
      >
        <span
          aria-hidden="true"
          className="bg-primary/40 absolute top-6 bottom-6 left-[1.375rem] w-0.5"
        />
        {members.map((member) => {
          const upNow = member.upNow;
          return (
            <li key={member.index} className="relative">
              <Button
                type="button"
                variant="ghost"
                aria-current={member.shown ? "step" : undefined}
                className={cn(
                  "h-auto min-h-12 w-full justify-start gap-3 rounded-xl px-1.5 py-1.5 text-left font-normal whitespace-normal",
                  member.shown && "bg-surface-raised/70",
                )}
                onClick={() => onSelectMember(member.index)}
              >
                <span
                  className={cn(
                    "ring-surface relative grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold ring-4",
                    member.doneThisRound
                      ? "bg-success/15 text-success"
                      : upNow
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-raised text-muted-foreground",
                  )}
                >
                  {member.tag}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={cn(
                      "text-base leading-tight font-semibold",
                      member.doneThisRound && !member.shown && "text-muted-foreground",
                    )}
                  >
                    {member.name}
                  </span>
                  {(upNow || member.doneThisRound) && round !== null && (
                    <span
                      className={cn(
                        "text-sm",
                        member.doneThisRound ? "text-success" : "text-primary font-medium",
                      )}
                    >
                      {member.doneThisRound ? t("supersetDoneThisRound") : t("supersetUpNow")}
                    </span>
                  )}
                </span>
                {member.doneThisRound && round !== null && (
                  <Check className="text-success size-5 shrink-0" aria-hidden="true" />
                )}
              </Button>
            </li>
          );
        })}
      </ol>

      {/* Rounds by member: what's logged, and which set is up now. */}
      <table className="w-full table-fixed border-separate border-spacing-1.5 border-t pt-1.5 text-sm md:border-t-0 md:border-l md:pt-0 md:pl-4">
        <thead>
          <tr className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            <th scope="col" className="w-20 text-left font-semibold">
              {t("supersetRoundHeading")}
            </th>
            {members.map((member) => (
              <th key={member.index} scope="col" className="text-left font-semibold">
                <span className="sr-only">{member.name}</span>
                <span aria-hidden="true">{member.tag}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rounds.map((r, index) => (
            <tr key={index}>
              <th
                scope="row"
                className={cn(
                  "text-left font-semibold tabular-nums",
                  index === round ? "text-primary" : "text-muted-foreground",
                )}
              >
                {t("supersetRoundLabel", { number: index + 1 })}
              </th>
              {r.cells.map((cell) => (
                <td key={cell.key} className="p-0">
                  {cell.state === "none" ? (
                    <span className="sr-only">{t("supersetNoSet")}</span>
                  ) : (
                    <Button
                      type="button"
                      variant="ghost"
                      className={cn(
                        "h-10 w-full justify-start rounded-lg px-2 text-sm font-semibold tabular-nums",
                        cell.state === "done" &&
                          "bg-success/10 text-success hover:bg-success/15 hover:text-success",
                        cell.state === "next" &&
                          "bg-surface-raised text-primary ring-primary hover:text-primary ring-1 ring-inset",
                        cell.state === "todo" && "bg-surface-raised/60 text-muted-foreground",
                      )}
                      onClick={cell.onSelect}
                    >
                      <span className="truncate" aria-hidden={cell.state === "todo" || undefined}>
                        {cell.state === "done"
                          ? cell.value
                          : cell.state === "next"
                            ? t("supersetUpNow")
                            : t("supersetNotYet")}
                      </span>
                      {cell.state === "todo" && (
                        <span className="sr-only">{t("supersetNotYetLabel")}</span>
                      )}
                    </Button>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
