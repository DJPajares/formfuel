import { redirect } from "next/navigation";

/** Exercise availability moved to Settings (2026-12-12); old links still land there. */
export default function Page() {
  redirect("/settings/exercises");
}
