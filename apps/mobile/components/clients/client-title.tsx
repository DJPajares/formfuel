import { useTranslations } from "use-intl";
import { SubPageTitle } from "../page-title";

/** The top of a page about one client: the way back to them, what the page is, and whose. */
export function ClientTitle({
  clientId,
  name,
  title,
}: {
  clientId: string;
  /** Empty while it isn't known yet. */
  name: string;
  title: string;
}) {
  const t = useTranslations("Clients");
  return (
    <SubPageTitle
      title={title}
      description={name || undefined}
      backLabel={t("backTo", { name })}
      to={{ pathname: "/clients/[clientId]", params: { clientId } }}
    />
  );
}
