import { redirect } from "next/navigation";
import { Suspense } from "react";

async function Redirect({ params }: { params: Promise<{ clientId: string }> }) {
  const { clientId } = await params;
  redirect(`/coach/clients?client=${encodeURIComponent(clientId)}`);
  return null;
}

// A trimmed sub-page URL lands on the client's dashboard.
export default function Page({ params }: { params: Promise<{ clientId: string }> }) {
  return (
    <Suspense>
      <Redirect params={params} />
    </Suspense>
  );
}
