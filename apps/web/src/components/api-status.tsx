"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";

type Status = { state: "loading" } | { state: "ok"; version: string } | { state: "down" };

// Scaffold check that the web app reaches the API through the typed client.
// Strings move to next-intl catalogs in #9.
export function ApiStatus() {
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
      API:{" "}
      <span className="text-foreground font-medium">
        {status.state === "loading" && "checking…"}
        {status.state === "ok" && `online (v${status.version})`}
        {status.state === "down" && "unreachable"}
      </span>
    </output>
  );
}
