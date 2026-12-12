import { appLink, sendMail } from "./mail.js";

export async function deliverInvite(email, token, env, transport) {
  const link = appLink(env, "/pro#invite=" + token);
  if (!link) return { link, delivery: "manual" };
  const delivery = await sendMail(env, email, "Join your ToolNest workspace",
    "A workspace owner invited you to ToolNest. Sign in or create an account with this email address, then select Accept invitation within seven days.\n\n" +
    link + "\n\nOnly use this invitation if you recognize the request. Keep this link private.", transport);
  return { link, delivery };
}
