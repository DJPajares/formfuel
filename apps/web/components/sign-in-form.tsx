"use client";

import { useTranslations } from "next-intl";
import { useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getSupabase } from "@/lib/supabase/client";
import { isAuthConfigured } from "@/lib/supabase/env";

type Status = "idle" | "sending" | "sent" | "sendFailed" | "googleFailed";

const callbackUrl = () => `${window.location.origin}/auth/callback`;

/** The callback sends a failed sign-in back with ?failed=1 (no personal data in the URL). */
function CallbackError() {
  const t = useTranslations("SignIn");
  if (!useSearchParams().has("failed")) return null;
  return (
    <p className="border-destructive/50 rounded-lg border p-3 text-sm" role="alert">
      {t("callbackFailed")}
    </p>
  );
}

/** Magic link or Google sign-in. Signing in for the first time creates the account. */
export function SignInForm() {
  const t = useTranslations("SignIn");
  const tAccount = useTranslations("Account");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");

  if (!isAuthConfigured) {
    return <p className="text-muted-foreground text-sm">{tAccount("notConfigured")}</p>;
  }

  async function sendLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus("sending");
    const { error } = await getSupabase().auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: callbackUrl() },
    });
    setStatus(error ? "sendFailed" : "sent");
  }

  async function continueWithGoogle() {
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: callbackUrl() },
    });
    if (error) setStatus("googleFailed");
  }

  if (status === "sent") {
    return (
      <div className="flex flex-col gap-4" aria-live="polite">
        <h2 className="text-xl font-semibold">{t("sentTitle")}</h2>
        <p className="text-muted-foreground">{t("sentBody", { email: email.trim() })}</p>
        <Button variant="outline" className="h-11 w-full" onClick={() => setStatus("idle")}>
          {t("useAnother")}
        </Button>
      </div>
    );
  }

  const error = status === "sendFailed" || status === "googleFailed" ? t(status) : null;

  return (
    <div className="flex flex-col gap-6">
      {status === "idle" && (
        <Suspense>
          <CallbackError />
        </Suspense>
      )}
      {error && (
        <p
          className="border-destructive/50 text-foreground rounded-lg border p-3 text-sm"
          role="alert"
        >
          {error}
        </p>
      )}
      <form className="flex flex-col gap-3" onSubmit={sendLink}>
        <Label htmlFor="email">{t("emailLabel")}</Label>
        <Input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          placeholder={t("emailPlaceholder")}
          className="h-11 text-base"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <Button type="submit" size="lg" className="h-11 w-full" disabled={status === "sending"}>
          {status === "sending" ? t("sending") : t("sendLink")}
        </Button>
      </form>
      <p className="text-muted-foreground flex items-center gap-3 text-sm">
        <span className="bg-border h-px flex-1" aria-hidden="true" />
        {t("or")}
        <span className="bg-border h-px flex-1" aria-hidden="true" />
      </p>
      <Button
        variant="outline"
        size="lg"
        className="h-11 w-full"
        onClick={() => void continueWithGoogle()}
      >
        {t("google")}
      </Button>
    </div>
  );
}
