"use client";

import { SerwistProvider } from "@serwist/turbopack/react";
import type { ReactNode } from "react";

// Registers the service worker in production builds only (docs/development.md, offline testing).
// No reload when the connection returns: the sync queue picks up on its own, and a reload mid-set
// would drop the values being adjusted in live mode.
export function PwaProvider({ children }: { children: ReactNode }) {
  return (
    <SerwistProvider
      swUrl="/serwist/sw.js"
      disable={process.env.NODE_ENV === "development"}
      reloadOnOnline={false}
    >
      {children}
    </SerwistProvider>
  );
}
