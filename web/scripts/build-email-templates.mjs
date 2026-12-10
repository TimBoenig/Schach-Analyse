// Builds the Supabase auth e-mail templates in supabase/email-templates/ from
// one layout, so all mails share the app's look (dark header, gold accent,
// serif headline). Run: node scripts/build-email-templates.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const OUT = fileURLToPath(new URL("../supabase/email-templates/", import.meta.url));
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const SERIF = "'Instrument Serif',Georgia,'Times New Roman',serif";
const GOLD = "#c9a45c";
// Keep in step with src/brand.ts (this script runs in plain Node, without the TS build).
const BRAND = "EndGameKing";
const SITE_URL = "https://endgameking.com";

const benefit = (title, text) => `
<tr><td style="padding:0 0 12px;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td valign="top" style="padding:2px 12px 0 0;"><div style="width:22px;height:22px;border-radius:11px;background:#f5ecd8;color:#8a6a24;font:700 12px/22px ${SANS};text-align:center;">&#10003;</div></td>
<td style="font:14px/1.5 ${SANS};color:#3a3a3a;"><strong style="color:#14120e;">${title}</strong><br>${text}</td>
</tr></table>
</td></tr>`;

// The link points at our own domain, not at the Supabase address: a link whose
// domain differs from the sender's is a classic spam signal. The app redeems
// the token itself (storage/sync.ts, redeemMailToken).
const link = (type) => `{{ .SiteURL }}/#token_hash={{ .TokenHash }}&type=${type}`;

const UI = {
  de: { broken: "Funktioniert der Knopf nicht? Kopiere diesen Link in deinen Browser:", tag: "deine Partien, dein Profil, dein Training", legal: "Impressum", auto: "Diese Mail wurde automatisch verschickt, weil jemand diese Adresse in der App eingegeben hat." },
  en: { broken: "Button not working? Copy this link into your browser:", tag: "your games, your profile, your training", legal: "Legal notice", auto: "This email was sent automatically because someone entered this address in the app." },
};

function mail(lang, { type, title, preheader, lead, button, extra = "", note }) {
  const url = link(type);
  const ui = UI[lang];
  return `<!doctype html>
<html lang="${lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${title}</title></head>
<body style="margin:0;padding:0;background:#f3f1ec;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f1ec;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:500px;background:#ffffff;border-radius:18px;overflow:hidden;">
<tr><td style="background:#0d0e11;padding:22px 30px;border-bottom:3px solid ${GOLD};">
<span style="font:24px/1 ${SERIF};color:${GOLD};">&#9818;</span>
<span style="font:22px/1 ${SERIF};color:#f4f1e8;letter-spacing:.3px;padding-left:8px;">${BRAND}</span>
</td></tr>
<tr><td style="padding:34px 30px 6px;">
<h1 style="margin:0 0 14px;font:400 30px/1.15 ${SERIF};color:#14120e;">${title}</h1>
<p style="margin:0 0 26px;font:15px/1.65 ${SANS};color:#3a3a3a;">${lead}</p>
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:#0d0e11;">
<a href="${url}" style="display:inline-block;padding:15px 28px;font:600 15px ${SANS};color:#f4dca2;text-decoration:none;border-radius:999px;">${button}</a>
</td></tr></table>
${extra}
<p style="margin:24px 0 0;font:13px/1.6 ${SANS};color:#6b6b6b;">${note}</p>
</td></tr>
<tr><td style="padding:20px 30px 30px;">
<p style="margin:0;padding-top:16px;border-top:1px solid #ece8df;font:12px/1.6 ${SANS};color:#8a8a8a;">${ui.broken}<br><a href="${url}" style="color:#6b6b6b;word-break:break-all;">${url}</a></p>
</td></tr>
</table>
<p style="margin:16px 0 0;font:12px/1.6 ${SANS};color:#9a9a9a;"><a href="${SITE_URL}" style="color:#9a9a9a;text-decoration:none;">${BRAND}.com</a> &middot; ${ui.tag} &middot; <a href="${SITE_URL}/#/rechtliches" style="color:#9a9a9a;">${ui.legal}</a><br>${ui.auto}</p>
</td></tr></table>
</body></html>
`;
}

// German is the default; user_metadata.lang = "en" (set by the app, storage/sync.ts) switches to English.
// The variable keeps the condition safe when a user has no lang yet (older accounts).
const pick = (de, en) =>
  `{{ $l := "" }}{{ if .Data.lang }}{{ $l = .Data.lang }}{{ end }}{{ if eq $l "en" }}${en}{{ else }}${de}{{ end }}`;

const texts = {
  "confirm-signup.html": {
    type: "signup",
    de: {
      title: "Willkommen! Bestätige deine E-Mail",
      preheader: "Ein Klick, dann sind deine Partien gesichert und auf jedem Gerät dabei.",
      lead: "Schön, dass du dabei bist! Bestätige kurz deine Adresse, dann ist dein Konto fertig und deine Partien werden gesichert.",
      button: "E-Mail bestätigen",
      head: "Das bringt dir dein Konto",
      b: [["Nichts geht verloren", "Deine Partien und Analysen sind online gesichert."], ["Auf jedem Gerät", "PC, iPad und Handy zeigen dasselbe Profil und dieselben Statistiken."], ["Training läuft weiter", "Tagesplan und Fortschritt merken sich, wo du aufgehört hast."]],
      note: "Du hast dich nicht registriert? Dann ignoriere diese Mail einfach, es wird kein Konto angelegt.",
    },
    en: {
      title: "Welcome! Confirm your email",
      preheader: "One click and your games are backed up and available on every device.",
      lead: "Great to have you! Confirm your address and your account is ready, with your games safely backed up.",
      button: "Confirm email",
      head: "What your account gives you",
      b: [["Nothing gets lost", "Your games and analyses are backed up online."], ["On every device", "PC, iPad and phone show the same profile and the same stats."], ["Training carries on", "Your daily plan and progress remember where you left off."]],
      note: "You did not sign up? Just ignore this email, no account will be created.",
    },
  },
  "magic-link.html": {
    type: "magiclink",
    de: {
      title: "Dein Anmeldelink",
      preheader: "Ein Klick und du bist angemeldet, ganz ohne Passwort.",
      lead: `Tippe auf den Knopf und du bist bei ${BRAND} angemeldet. Der Link gilt eine Stunde und nur einmal.`,
      button: "Jetzt anmelden",
      note: "Du wolltest dich nicht anmelden? Dann ignoriere diese Mail einfach. Ohne den Link kommt niemand in dein Konto.",
    },
    en: {
      title: "Your sign-in link",
      preheader: "One click and you are signed in, no password needed.",
      lead: `Tap the button to sign in to ${BRAND}. The link is valid for one hour and works once.`,
      button: "Sign in now",
      note: "You did not want to sign in? Just ignore this email. Nobody can get into your account without the link.",
    },
  },
  "reset-password.html": {
    type: "recovery",
    de: {
      title: "Neues Passwort festlegen",
      preheader: "Mit diesem Link legst du ein neues Passwort fest.",
      lead: "Du hast ein neues Passwort angefordert. Öffne den Link, dann kannst du in der App direkt ein neues festlegen. Der Link gilt eine Stunde.",
      button: "Neues Passwort festlegen",
      note: "Du hast nichts angefordert? Dann ignoriere diese Mail einfach, dein bisheriges Passwort bleibt gültig.",
    },
    en: {
      title: "Set a new password",
      preheader: "Use this link to set a new password.",
      lead: "You asked for a new password. Open the link and you can set one right in the app. The link is valid for one hour.",
      button: "Set new password",
      note: "You did not ask for this? Just ignore this email, your current password stays valid.",
    },
  },
  "change-email.html": {
    type: "email_change",
    de: {
      title: "Neue E-Mail-Adresse bestätigen",
      preheader: `Bestätige deine neue Adresse für ${BRAND}.`,
      lead: "Du möchtest dein Konto künftig mit <strong>{{ .NewEmail }}</strong> nutzen. Bestätige die Änderung mit einem Klick.",
      button: "Neue Adresse bestätigen",
      note: "Das warst du nicht? Dann ignoriere diese Mail, es ändert sich nichts.",
    },
    en: {
      title: "Confirm your new email address",
      preheader: `Confirm your new address for ${BRAND}.`,
      lead: "You want to use <strong>{{ .NewEmail }}</strong> for your account from now on. Confirm the change with one click.",
      button: "Confirm new address",
      note: "That was not you? Just ignore this email, nothing changes.",
    },
  },
};

const templates = Object.fromEntries(
  Object.entries(texts).map(([file, { type, de, en }]) => {
    const build = (lang, c) => {
      const { head, b, ...rest } = c;
      const extra = b
        ? `<p style="margin:30px 0 12px;font:600 13px ${SANS};color:#8a6a24;text-transform:uppercase;letter-spacing:.8px;">${head}</p>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%">${b.map(([a, x]) => benefit(a, x)).join("")}</table>`
        : "";
      return mail(lang, { type, ...rest, extra });
    };
    return [file, pick(build("de", de), build("en", en))];
  }),
);

for (const [file, html] of Object.entries(templates)) writeFileSync(OUT + file, html);
console.log(`Wrote ${Object.keys(templates).length} templates to ${OUT}`);
