import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SpikeLab } from "./spike-lab";

export const metadata: Metadata = {
  title: "PWA spike · FormFuel",
  robots: { index: false, follow: false },
};

// Dev-only route for the PWA spike (#6). Production builds serve it only when built with
// NEXT_PUBLIC_ENABLE_SPIKE=1 (for an iPhone test on a preview or tunnel). Removed with #18.
export default function SpikePage() {
  if (process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_ENABLE_SPIKE !== "1") {
    notFound();
  }
  return <SpikeLab />;
}
