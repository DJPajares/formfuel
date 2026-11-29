import { type NextRequest, NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Magic links and Google both return here with a one-time `code` (PKCE). Exchange it for a
// session cookie, then go home, where the first-run check happens. The code never stays in the URL.
export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const redirect = request.nextUrl.clone();
  redirect.search = "";
  redirect.pathname = "/";

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(redirect);
  }

  redirect.pathname = "/sign-in";
  redirect.searchParams.set("failed", "1");
  return NextResponse.redirect(redirect);
}
