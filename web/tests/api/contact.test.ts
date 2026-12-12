// Contact form: only checked messages reach Resend, with Reply-To set to the sender; bots and floods get nothing through.
import { afterEach, describe, expect, it, vi } from "vitest";

import { POST, parseContact } from "../../api/contact";
import { json, mockFetch } from "./helpers";

const send = (body: unknown, ip = "203.0.113.9") =>
  POST(
    new Request("https://endgameking.com/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json", "sec-fetch-site": "same-origin", "x-forwarded-for": ip },
      body: JSON.stringify(body),
    }),
  );

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("contact form", () => {
  it.each([
    [{ email: "a@b.de", message: "Hallo, kurze Frage zur App" }, { name: "", email: "a@b.de", message: "Hallo, kurze Frage zur App" }],
    [{ name: "Eve\r\nBcc: x@y.z", email: "a@b.de", message: "Hallo, kurze Frage" }, { name: "Eve Bcc: x@y.z", email: "a@b.de", message: "Hallo, kurze Frage" }],
    [{ email: "kein-at", message: "Hallo, kurze Frage" }, "email"],
    [{ email: "a@b.de\nBcc: x@y.z", message: "Hallo, kurze Frage" }, "email"],
    [{ email: "a@b.de", message: "kurz" }, "message"],
    [{ email: "a@b.de", message: "Hallo, kurze Frage", website: "http://spam" }, "spam"],
  ])("%j", (body, want) => expect(parseContact(JSON.stringify(body))).toEqual(want));

  it("mails the operator with Reply-To set to the sender", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    const calls = mockFetch(() => json({ id: "1" }));
    const r = await send({ name: "Ann", email: "ann@example.org", message: "Hallo, kurze Frage zur App" }, "198.51.100.1");
    expect(r.status).toBe(200);
    const mail = JSON.parse(String(calls[0].init?.body));
    expect(calls[0].url.href).toBe("https://api.resend.com/emails");
    expect(mail).toMatchObject({ to: ["support@endgameking.com"], reply_to: "ann@example.org" });
    expect(mail.text).toContain("Hallo, kurze Frage zur App");
  });

  it("sends nothing for bots, without a key, or past the limit", async () => {
    const calls = mockFetch(() => json({ id: "1" }));
    expect((await send({ email: "a@b.de", message: "Hallo, kurze Frage" })).status).toBe(503);
    vi.stubEnv("RESEND_API_KEY", "re_test");
    expect((await send({ email: "a@b.de", message: "Hallo, kurze Frage", website: "x" })).status).toBe(200);
    expect(calls).toHaveLength(0);
    const statuses = [];
    for (let i = 0; i < 6; i++) statuses.push((await send({ email: "a@b.de", message: "Hallo, kurze Frage" }, "192.0.2.50")).status);
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    expect(calls).toHaveLength(5);
  });
});
