// Lucena offers a free account during the first start: e-mail and password
// right here, or "Jetzt nicht" to go on without one. Signing in with an
// existing account ends the walk, the sync brings the data.
import type { ComponentProps } from "preact";
import { useState } from "preact/hooks";

import { BRAND } from "../../brand";
import { MIN_PASSWORD, passwordProblem, signUp, syncNow } from "../../storage/sync";
import { useSyncStatus } from "../useSyncStatus";
import { IconChevron } from "../icons";
import { Stage } from "./Stage";
import { t } from "../../i18n";

type Frame = Omit<ComponentProps<typeof Stage>, "say">;
type State = { at: "form" } | { at: "busy" } | { at: "mail"; email: string } | { at: "done" };

export function AccountStep({ frame, onNext, onSignIn }: { frame: Frame; onNext: () => void; onSignIn: () => void }) {
  const status = useSyncStatus();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [state, setState] = useState<State>({ at: "form" });
  const [error, setError] = useState<string | null>(null);
  const next = (label: string) => (
    <button class="btn primary" onClick={onNext}>
      {label}
      <IconChevron />
    </button>
  );

  // Signed in already (another tab, or the confirmation link came back): nothing to ask.
  if (state.at === "done" || (state.at === "form" && status.email)) {
    return <Stage {...frame} onNext={onNext} mood="wow" say={t("Dein Konto steht.")} sub={<p>{t("Ab jetzt sichere ich deine Partien, Analysen und dein Training. Auf jedem Gerät, auf dem du dich anmeldest, ist alles dabei.")}</p>} actions={next(t("Weiter"))} />;
  }
  if (state.at === "mail") {
    return (
      <Stage
        {...frame}
        onNext={onNext}
        mood="happy"
        say={t("Schau gleich in dein Postfach.")}
        sub={<p>{t("Ich habe dir eine Mail an {email} geschickt. Mit dem Link darin ist dein Konto bestätigt. Das geht auch später, wir machen jetzt weiter.", { email: state.email })}</p>}
        actions={next(t("Weiter"))}
      />
    );
  }

  const pwIssue = password ? passwordProblem(password) : null;
  const can = /.+@.+\..+/.test(email.trim()) && Boolean(password) && !pwIssue && state.at !== "busy";
  const submit = async (e: Event) => {
    e.preventDefault();
    if (!can) return;
    setState({ at: "busy" });
    setError(null);
    try {
      const needsConfirm = await signUp(email, password);
      if (needsConfirm) return setState({ at: "mail", email: email.trim() });
      void syncNow().catch(() => undefined);
      setState({ at: "done" });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState({ at: "form" });
    }
  };

  return (
    <Stage
      {...frame}
      // Enter submits the form; "Weiter" without an account is the skip button.
      onNext={undefined}
      mood={email ? "happy" : "think"}
      say={t("Willst du ein kostenloses Konto?")}
      sub={<p>{t("Dann gehen deine Analysen nie verloren und sind auf jedem Gerät dabei. Ohne Konto bleibt alles nur auf diesem Gerät. {BRAND} geht auch ohne.", { BRAND })}</p>}
      actions={
        <>
          <button class="btn" onClick={onNext}>
            {t("Jetzt nicht, danke")}
          </button>
          <button class="btn primary" type="submit" form="stage-account" disabled={!can}>
            {state.at === "busy" ? t("Einen Moment …") : t("Konto erstellen")}
          </button>
        </>
      }
    >
      <form id="stage-account" class="stage-field stage-account" onSubmit={(e) => void submit(e)}>
        <input type="email" value={email} onInput={(e) => setEmail(e.currentTarget.value)} placeholder={t("E-Mail")} aria-label={t("E-Mail")} autocomplete="email" inputMode="email" autocapitalize="off" spellcheck={false} />
        <input type="password" value={password} onInput={(e) => setPassword(e.currentTarget.value)} placeholder={t("Passwort")} aria-label={t("Passwort")} autocomplete="new-password" enterkeyhint="go" />
      </form>
      <p class={`stage-note${pwIssue || error ? " error" : ""}`} role={error ? "alert" : undefined}>
        {error ?? pwIssue ?? t("Mindestens {MIN_PASSWORD} Zeichen, mit einer Zahl oder einem Sonderzeichen.", { MIN_PASSWORD })}
      </p>
      <p class="stage-note">
        <button type="button" class="link-btn" onClick={onSignIn}>
          {t("Ich habe schon ein Konto")}
        </button>
        {" · "}
        <a href="#/rechtliches/datenschutz" target="_blank" rel="noopener">
          {t("Datenschutzerklärung")}
        </a>
      </p>
    </Stage>
  );
}
