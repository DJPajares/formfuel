"use client";

import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useState } from "react";
import { api } from "@/lib/api";

type Status = { state: "loading" } | { state: "ok"; version: string } | { state: "down" };

function emphasizeStatus(chunks: ReactNode) {
  return <span className="text-foreground font-medium">{chunks}</span>;
}

// Scaffold check that the web app reaches the API through the typed client.
export function ApiStatus() {
  const t = useTranslations("ApiStatus");
  const [status, setStatus] = useState<Status>({ state: "loading" });

  useEffect(() => {
    let cancelled = false;
    api.health
      .$get()
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const body = await res.json();
        if (!cancelled) setStatus({ state: "ok", version: body.version });
      })
      .catch(() => {
        if (!cancelled) setStatus({ state: "down" });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <output className="text-muted-foreground block text-sm" aria-live="polite">
      {t.rich("label", {
        state: status.state,
        version: status.state === "ok" ? status.version : "",
        status: emphasizeStatus,
      })}
    </output>
  );
}
