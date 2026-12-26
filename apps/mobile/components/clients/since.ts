import { useFormatter, useTranslations } from "use-intl";

/** "Coaching since Dec 1, 2026", by the phone's own date; empty for the coach themselves. */
export function useSince() {
  const t = useTranslations("Clients");
  const format = useFormatter();
  return (since: string | null | undefined) =>
    since
      ? t("since", {
          date: format.dateTime(new Date(since), {
            dateStyle: "medium",
            timeZone: new Intl.DateTimeFormat().resolvedOptions().timeZone,
          }),
        })
      : "";
}
