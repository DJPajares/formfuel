"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { inviteTokenFrom } from "@formfuel/shared";
import { type FormEvent, useCallback, useEffect, useId, useState } from "react";
import { CoachProfileCard } from "@/components/coach-profile-card";
import { ErrorNotice } from "@/components/error-notice";
import { homeViewFor, useMe } from "@/components/me-provider";
import { SignOutButton } from "@/components/sign-out-button";
import { ErrorState, LoadingState } from "@/components/states";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import { type CoachProfile, hasCoachDetails } from "@/lib/coach-profile";
import { clearPendingInvite, savePendingInvite, tokenFromHash } from "@/lib/pending-invite";

type Lookup =
  | { kind: "loading" }
  /** No invite yet, or it can't be used: the person types their code. */
  | { kind: "enter"; error?: "missing" | "unavailable" }
  | { kind: "failed" }
  | { kind: "open"; token: string; coachName: string; coachProfile: CoachProfile | null };

type AcceptStatus = "idle" | "accepting" | "alreadyCoached" | "ownInvite" | "failed";

/** Reads the token from `/invite#<token>` and asks the API whether it can still be accepted. */
async function lookUp(): Promise<Lookup> {
  // The fragment is read in the browser only; `/` brings the token back here after sign-in.
  const token = tokenFromHash(window.location.hash);
  if (!token) {
    return { kind: "enter", error: window.location.hash.length > 1 ? "missing" : undefined };
  }
  try {
    const res = await api.invites.lookup.$post({ json: { token } });
    if (res.status === 200) {
      const { coachName, coachProfile } = await res.json();
      return { kind: "open", token, coachName, coachProfile };
    }
    if (res.status === 404 || res.status === 422) {
      clearPendingInvite();
      return { kind: "enter", error: "unavailable" };
    }
    return { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}

/** Shows who invited the person and what that coach will see, then accepts (PRD §14, §20.3). */
export function InviteAccept() {
  const t = useTranslations("AcceptInvite");
  const router = useRouter();
  const { state, reload } = useMe();
  const [lookup, setLookup] = useState<Lookup>({ kind: "loading" });
  const [accept, setAccept] = useState<AcceptStatus>("idle");
  // For someone who already trains with a plan: start with the new coach now, or keep it.
  const [trainNow, setTrainNow] = useState(true);

  useEffect(() => {
    void lookUp().then(setLookup);
  }, []);

  const retry = useCallback(async () => {
    setLookup({ kind: "loading" });
    setLookup(await lookUp());
  }, []);

  async function acceptInvite(token: string) {
    setAccept("accepting");
    try {
      const res = await api.invites.accept.$post({ json: { token, trainNow } });
      if (res.status === 200) {
        clearPendingInvite();
        // Reload account state so the new coach relationship is reflected before opening Today.
        await reload();
        return router.replace("/today");
      }
      if (res.status === 401) {
        savePendingInvite(token);
        // The page stays mounted (hidden) while signing in, so come back to it idle.
        setAccept("idle");
        return router.push("/sign-in");
      }
      if (res.status === 404) {
        clearPendingInvite();
        return setLookup({ kind: "enter", error: "unavailable" });
      }
      if (res.status === 409) {
        const { error } = await res.json();
        return setAccept(error.code === "own_invite" ? "ownInvite" : "alreadyCoached");
      }
      setAccept("failed");
    } catch {
      setAccept("failed");
    }
  }

  if (lookup.kind === "loading" || state.kind === "loading") {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-muted-foreground text-sm" aria-live="polite">
          {t("checking")}
        </p>
        <LoadingState rows={2} />
      </div>
    );
  }
  if (lookup.kind === "enter") {
    const me = state.kind === "ready" ? state.me : null;
    return (
      <EnterCode
        error={lookup.error}
        backHref={!me ? "/" : homeViewFor(me) === "coach" ? "/coach/profile" : "/profile"}
        onToken={(token) => {
          // As if they had opened the link, so a reload keeps their place.
          window.history.replaceState(null, "", `#${token}`);
          void retry();
        }}
      />
    );
  }
  if (lookup.kind === "failed") {
    return (
      <ErrorState
        title={t("failedTitle")}
        description={t("failedBody")}
        onRetry={() => void retry()}
      />
    );
  }

  if (state.kind === "failed") {
    return (
      <ErrorState
        title={t("failedTitle")}
        description={t("failedBody")}
        onRetry={() => void reload()}
      />
    );
  }

  const { token, coachName, coachProfile } = lookup;
  const coach = coachName || t("someone");
  const acceptError =
    accept === "alreadyCoached" || accept === "ownInvite" || accept === "failed"
      ? t(accept === "failed" ? "acceptFailed" : accept)
      : null;
  const signedIn = state.kind === "ready";
  // Already training with a coach's plan or their own: ask when to start with this coach.
  const hasPlan =
    signedIn &&
    (state.me.trainingWith === undefined
      ? state.me.hasActiveCoach
      : state.me.trainingWith !== null);
  const choices = [
    { now: true, title: t("startNow", { coach }), body: t("startNowBody") },
    { now: false, title: t("startLater"), body: t("startLaterBody", { coach }) },
  ];

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
        {coachName ? t("heading", { coach: coachName }) : t("headingUnnamed")}
      </h1>

      {coachName && hasCoachDetails(coachProfile) && (
        <CoachProfileCard name={coachName} profile={coachProfile} />
      )}

      <section
        aria-labelledby="invite-sees"
        className="bg-surface flex flex-col gap-3 rounded-lg border p-4"
      >
        <h2 id="invite-sees" className="font-medium">
          {t("seesTitle", { coach })}
        </h2>
        <ul className="text-muted-foreground flex list-disc flex-col gap-1 pl-5 text-base md:text-sm">
          <li>{t("seesPlan")}</li>
          <li>{t("seesReadiness")}</li>
          <li>{t("seesNutrition")}</li>
          <li>{t("seesHistory")}</li>
        </ul>
        <p className="text-muted-foreground text-base md:text-sm">{t("notSees")}</p>
        <p className="text-muted-foreground text-base md:text-sm">{t("endAnyTime")}</p>
      </section>

      {acceptError && <ErrorNotice>{acceptError}</ErrorNotice>}
      {accept === "alreadyCoached" && (
        <Link
          href="/profile"
          className={buttonVariants({
            variant: "outline",
            className: "h-11 w-full md:w-auto md:self-start",
          })}
        >
          {t("openProfile")}
        </Link>
      )}

      {hasPlan && (
        <section aria-labelledby="invite-when" className="flex flex-col gap-2.5">
          <h2 id="invite-when" className="font-medium">
            {t("whenTitle")}
          </h2>
          {choices.map((choice) => (
            <Button
              key={String(choice.now)}
              variant="outline"
              aria-pressed={trainNow === choice.now}
              onClick={() => setTrainNow(choice.now)}
              className="bg-surface aria-pressed:border-primary aria-pressed:bg-primary/10 h-auto flex-col items-start gap-1 rounded-lg p-4 text-left font-normal whitespace-normal"
            >
              <span className="font-semibold">{choice.title}</span>
              <span className="text-muted-foreground text-base md:text-sm">{choice.body}</span>
            </Button>
          ))}
        </section>
      )}

      {signedIn ? (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-base md:text-sm">
            {state.me.displayName
              ? t("signedInAs", { name: state.me.displayName, coach })
              : t("signedInUnnamed", { coach })}
          </p>
          <div className="flex flex-col gap-3 md:flex-row md:items-start">
            <Button
              size="lg"
              className="h-11 w-full md:w-auto md:px-6"
              focusableWhenDisabled
              disabled={
                accept === "accepting" || accept === "alreadyCoached" || accept === "ownInvite"
              }
              onClick={() => void acceptInvite(token)}
            >
              {accept === "accepting"
                ? t("accepting")
                : hasPlan && !trainNow
                  ? t("acceptLater")
                  : t("accept")}
            </Button>
            <SignOutButton
              label={t("useAnother")}
              onSignedOut={() => {
                savePendingInvite(token);
                setAccept("idle");
                router.push("/sign-in");
              }}
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-muted-foreground text-base md:text-sm">{t("signInPrompt")}</p>
          <Link
            href="/sign-in"
            onClick={() => savePendingInvite(token)}
            className={buttonVariants({
              size: "lg",
              className: "h-11 w-full md:w-auto md:self-start md:px-6",
            })}
          >
            {t("signIn")}
          </Link>
        </div>
      )}
    </div>
  );
}

/** For someone who has the code, not the link: say on another device, or read out by the coach. */
function EnterCode({
  error,
  backHref,
  onToken,
}: {
  error?: "missing" | "unavailable";
  backHref: string;
  onToken: (token: string) => void;
}) {
  const t = useTranslations("AcceptInvite");
  const id = useId();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState(error);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = inviteTokenFrom(text);
    if (token) onToken(token);
    else setProblem("missing");
  }

  return (
    <form className="flex flex-col gap-5" onSubmit={submit}>
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{t("enterTitle")}</h1>
        <p className="text-muted-foreground">{t("enterBody")}</p>
      </div>
      {problem && <ErrorNotice>{t(`${problem}Body`)}</ErrorNotice>}
      <div className="flex flex-col gap-2">
        <Label htmlFor={id}>{t("codeLabel")}</Label>
        <Input
          id={id}
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          aria-invalid={problem !== undefined}
          className="h-12 text-lg"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-3 md:flex-row">
        <Button type="submit" size="lg" className="h-11 w-full md:w-auto md:px-6">
          {t("check")}
        </Button>
        <Link
          href={backHref}
          className={buttonVariants({ variant: "outline", className: "h-11 w-full md:w-auto" })}
        >
          {t("back")}
        </Link>
      </div>
    </form>
  );
}
