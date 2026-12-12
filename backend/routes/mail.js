export function appLink(env, path) {
  try {
    const base = new URL(env.PUBLIC_APP_URL);
    if (base.protocol === "https:") return new URL(path, base.origin).href;
  } catch { /* No public HTTPS origin configured. */ }
}

export function mailMode(env) {
  if (!appLink(env, "/") || !env.RESEND_API_KEY || !env.INVITE_FROM_EMAIL) return "off";
  return /@resend\.dev\s*>?\s*$/i.test(env.INVITE_FROM_EMAIL) ? "test" : "public";
}

export function canSend(env, email) {
  const mode = mailMode(env);
  return mode === "public" || (mode === "test" && email === env.TEST_EMAIL_RECIPIENT?.trim().toLowerCase());
}

export async function sendMail(env, email, subject, text, transport = fetch) {
  if (!canSend(env, email)) return "manual";
  try {
    const response = await transport("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: "Bearer " + env.RESEND_API_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.INVITE_FROM_EMAIL, to: [email], subject, text }),
      signal: AbortSignal.timeout(10000),
    });
    return response.ok ? "submitted" : "failed";
  } catch { return "failed"; }
}
