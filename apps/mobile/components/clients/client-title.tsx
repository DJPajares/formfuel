import { useTranslations } from "use-intl";
import { SubPageTitle } from "../page-title";

/** The top of a page about one client: the way back to them, what the page is, and whose. */
export function ClientTitle({
  clientId,
  name,
  title,
}: {
  clientId: string;
  name: string;
  title: string;
}) {
  const t = useTranslations("Clients");
  return (
    <SubPageTitle
      title={title}
      description={name}
      backLabel={t("backTo", { name })}
      to={{ pathname: "/clients/[clientId]", params: { clientId } }}
    />
  );
}
