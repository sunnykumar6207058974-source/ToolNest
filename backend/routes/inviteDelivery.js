export async function deliverInvite(email, token, env, transport) {
  let link;
  try {
    const base = new URL(env.PUBLIC_APP_URL);
    if (base.protocol === "https:") link = new URL("/pro#invite=" + token, base).href;
  } catch { /* Local development uses the browser-generated link. */ }
  if (!link || !env.RESEND_API_KEY || !env.INVITE_FROM_EMAIL) return {link, delivery:"manual"};
  try {
    const response = await transport("https://api.resend.com/emails", {
      method:"POST",
      headers:{Authorization:"Bearer " + env.RESEND_API_KEY, "Content-Type":"application/json"},
      body:JSON.stringify({from:env.INVITE_FROM_EMAIL,to:[email],subject:"Join your ToolNest workspace",
        text:"Sign in to ToolNest with this email address and accept your workspace invitation within seven days.\n\n" + link}),
      signal:AbortSignal.timeout(10000)
    });
    return {link, delivery:response.ok ? "submitted" : "failed"};
  } catch { return {link, delivery:"failed"}; }
}
