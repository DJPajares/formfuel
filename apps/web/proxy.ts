import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Skip static files, the service worker, the manifest and icons.
  matcher: [
    "/((?!_next/static|_next/image|serwist/|manifest.webmanifest|icons/|favicon.ico|apple-icon.png|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
