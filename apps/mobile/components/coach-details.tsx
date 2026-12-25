import { View } from "react-native";
import { Text } from "./text";
import { useTranslations } from "use-intl";
import type { CoachProfile } from "../lib/coaches";

/** Where and how the coach works, as one quiet line ("Singapore · Online and in person"). */
export function useCoachWhere(profile: CoachProfile): string {
  const t = useTranslations("CoachProfile");
  return [profile.location, profile.format && t("formatLine", { format: profile.format })]
    .filter(Boolean)
    .join(t("separator"));
}

/** About, specialties and how they coach. Each part shows only when the coach filled it in. */
export function CoachDetails({ profile }: { profile: CoachProfile }) {
  return (
    <View className="gap-4">
      {profile.bio && <Text className="text-base text-foreground">{profile.bio}</Text>}
      {profile.specialties.length > 0 && <CoachSpecialties profile={profile} />}
      <CoachFacts profile={profile} />
    </View>
  );
}

export function CoachSpecialties({ profile }: { profile: CoachProfile }) {
  const t = useTranslations("CoachProfile");
  return (
    <View accessibilityLabel={t("specialties")} className="flex-row flex-wrap gap-2">
      {profile.specialties.map((item) => (
        <Text
          key={item}
          className="rounded-full bg-primary/15 px-3 py-1.5 text-sm font-medium text-primary"
        >
          {item}
        </Text>
      ))}
    </View>
  );
}

/** Experience, check-ins, languages and certifications, or nothing when none is filled in. */
export function CoachFacts({ profile }: { profile: CoachProfile }) {
  const t = useTranslations("CoachProfile");
  const facts = [
    [
      t("experience"),
      profile.experienceYears === null ? null : t("years", { years: profile.experienceYears }),
    ],
    [t("checkIns"), profile.checkIns],
    [t("languages"), profile.languages],
    [t("certifications"), profile.certifications],
  ].filter((fact): fact is [string, string] => Boolean(fact[1]));
  if (facts.length === 0) return null;
  return (
    <View>
      {facts.map(([label, value], i) => (
        <View
          key={label}
          accessible
          className={`min-h-11 flex-row items-center justify-between gap-4 py-2.5 ${
            i > 0 ? "border-t border-border" : ""
          }`}
        >
          <Text className="text-base text-muted-foreground md:text-sm">{label}</Text>
          <Text className="flex-1 text-right text-base text-foreground md:text-sm">{value}</Text>
        </View>
      ))}
    </View>
  );
}
