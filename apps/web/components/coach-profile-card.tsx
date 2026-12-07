"use client";

import { UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { initialsOf } from "@/components/profile-card";
import type { CoachProfile } from "@/lib/coach-profile";
import { cn } from "@/lib/utils";

/** Where and how the coach works, as one quiet line ("Singapore · Online and in person"). */
export function useCoachWhere(profile: CoachProfile): string | null {
  const t = useTranslations("CoachProfile");
  const parts = [profile.location, profile.format && t("formatLine", { format: profile.format })];
  const line = parts.filter(Boolean).join(t("separator"));
  return line || null;
}

/** "Taking new clients" or not, as a small badge. */
export function TakingClientsBadge({ taking }: { taking: boolean }) {
  const t = useTranslations("CoachProfile");
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-sm font-medium",
        taking ? "bg-success/15 text-success" : "bg-surface-raised text-muted-foreground",
      )}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {taking ? t("taking") : t("notTaking")}
    </span>
  );
}

/** About, specialties and how they coach. Each part shows only when the coach filled it in. */
export function CoachProfileDetails({ profile }: { profile: CoachProfile }) {
  const t = useTranslations("CoachProfile");
  const facts = [
    profile.experienceYears !== null && {
      key: "experience",
      label: t("experience"),
      value: t("years", { years: profile.experienceYears }),
    },
    profile.checkIns && { key: "checkIns", label: t("checkIns"), value: profile.checkIns },
    profile.languages && { key: "languages", label: t("languages"), value: profile.languages },
    profile.certifications && {
      key: "certifications",
      label: t("certifications"),
      value: profile.certifications,
    },
  ].filter((fact): fact is { key: string; label: string; value: string } => Boolean(fact));

  return (
    <div className="flex flex-col gap-4">
      {profile.bio && <p className="leading-relaxed whitespace-pre-line">{profile.bio}</p>}
      {profile.specialties.length > 0 && (
        <ul aria-label={t("specialties")} className="flex flex-wrap gap-2">
          {profile.specialties.map((item) => (
            <li
              key={item}
              className="bg-primary/12 text-primary flex h-8 items-center rounded-full px-3 text-sm font-medium"
            >
              {item}
            </li>
          ))}
        </ul>
      )}
      {facts.length > 0 && (
        <dl className="grid grid-cols-2 gap-2">
          {facts.map((fact) => (
            <div key={fact.key} className="bg-surface-raised flex flex-col gap-0.5 rounded-xl p-3">
              <dt className="text-muted-foreground text-sm">{fact.label}</dt>
              <dd className="font-medium wrap-anywhere">{fact.value}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

/**
 * A coach as people they invite and their clients see them: name, headline, where they coach,
 * and the details they chose to share. Never shows counts or client data.
 */
export function CoachProfileCard({
  name,
  profile,
  headingLevel = "h2",
}: {
  name: string;
  profile: CoachProfile;
  headingLevel?: "h2" | "h3";
}) {
  const where = useCoachWhere(profile);
  const Heading = headingLevel;
  const initials = initialsOf(name);
  return (
    <section className="bg-card flex flex-col gap-4 rounded-2xl border p-4 md:p-5">
      <div className="flex items-center gap-3.5">
        <div
          aria-hidden="true"
          className="bg-surface-raised text-primary flex size-14 shrink-0 items-center justify-center rounded-full text-xl font-bold"
        >
          {initials || <UserRound className="size-6" />}
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <Heading className="text-lg font-semibold wrap-anywhere">{name}</Heading>
          {profile.headline && <p className="wrap-anywhere">{profile.headline}</p>}
          {where && <p className="text-muted-foreground text-sm wrap-anywhere">{where}</p>}
        </div>
      </div>
      {/* Only the good news: someone holding the coach's own invite shouldn't read "not taking". */}
      {profile.takingClients && (
        <div>
          <TakingClientsBadge taking />
        </div>
      )}
      <CoachProfileDetails profile={profile} />
    </section>
  );
}
