import { BackLink, PageTitle } from "../page-title";

/** The top of a page about one client: the way back to them, and what the page is. */
export function ClientTitle({
  clientId,
  name,
  title,
}: {
  clientId: string;
  name: string;
  title: string;
}) {
  return (
    <>
      <BackLink
        look="arrow"
        label={name}
        to={{ pathname: "/clients/[clientId]", params: { clientId } }}
      />
      <PageTitle strong title={title} />
    </>
  );
}
