import { waitUntil } from "@vercel/functions";
import { writeTransaction } from "../db/remote.js";
import { generateSessionToken, hashPassword, hashSessionToken } from "../utils/crypto.js";
import { normalizeEmail, HttpError, validateNewPassword } from "../utils/validation.js";
import { appLink, canSend, mailMode, sendMail } from "./mail.js";

export function createAccountLinks(db, config, { env = process.env, transport = fetch, defer = waitUntil } = {}) {
  const invalid = () => new HttpError(400, "INVALID_LINK", "This link is invalid, expired or already used. Request a new link.");
  async function issue(user, purpose) {
    if (!canSend(env, user.email)) return "manual";
    const reset = purpose === "reset";
    const token = generateSessionToken();
    const digest = hashSessionToken(token);
    const now = Date.now();
    const expires = now + (reset ? 30 * 60000 : 86400000);
    await db.prepare("DELETE FROM account_links WHERE expires_at <= ?").run(now);
    const result = await db.prepare(`INSERT INTO account_links(user_id,email,purpose,token_hash,issued_at,expires_at)
      VALUES (?,?,?,?,?,?) ON CONFLICT(user_id,purpose) DO UPDATE SET
      email=excluded.email, token_hash=excluded.token_hash, issued_at=excluded.issued_at, expires_at=excluded.expires_at
      WHERE account_links.issued_at <= ?`).run(user.id, user.email, purpose, digest, now, expires, now - 60000);
    if (!result.changes) return "recent";
    const link = appLink(env, (reset ? "/reset-password" : "/verify-email") + "#token=" + token);
    const title = reset ? "Reset your ToolNest password" : "Verify your ToolNest email";
    const instructions = reset ? "Choose a new password within 30 minutes." :
      "Sign in to the account you created and confirm your email within 24 hours.";
    const status = await sendMail(env, user.email, title, instructions + "\n\n" + link +
      "\n\nThis link works once. If you did not request it, ignore this email. Never share this link.", transport);
    if (status !== "submitted") {
      await db.prepare("DELETE FROM account_links WHERE token_hash=?").run(digest);
    }
    return status;
  }

  async function consume(token, purpose, userId, passwordHash) {
    if (typeof token !== "string" || !/^[\w-]{43}$/.test(token)) throw invalid();
    const digest = hashSessionToken(token);
    await writeTransaction(db, async tx => {
      const now = Date.now();
      const row = await tx.prepare(`SELECT l.user_id, l.email FROM account_links l
        JOIN users u ON u.id=l.user_id AND u.email=l.email
        WHERE l.token_hash=? AND l.purpose=? AND l.expires_at>?`).get(digest, purpose, now);
      if (!row || (purpose === "verify" && userId !== row.user_id)) throw invalid();
      const removed = await tx.prepare("DELETE FROM account_links WHERE token_hash=?").run(digest);
      if (!removed.changes) throw invalid();
      if (purpose === "reset") {
        const iso = new Date(now).toISOString();
        await tx.prepare("UPDATE users SET password_hash=?,updated_at=? WHERE id=?").run(passwordHash, iso, row.user_id);
        await tx.prepare("UPDATE sessions SET revoked_at=? WHERE user_id=? AND revoked_at IS NULL").run(iso, row.user_id);
        await tx.prepare("DELETE FROM account_links WHERE user_id=?").run(row.user_id);
      } else {
        await tx.prepare(`INSERT INTO verified_emails(user_id,email,verified_at) VALUES(?,?,?)
          ON CONFLICT(user_id) DO UPDATE SET email=excluded.email,verified_at=excluded.verified_at`)
          .run(row.user_id, row.email, now);
      }
    });
  }

  function background(task) {
    defer(task.catch(() => console.error("ToolNest account email could not be processed.")));
  }

  return {
    onSignup(user) {
      if (canSend(env, user.email)) background(issue(user, "verify"));
    },
    async resend(req, res) {
      if (req.user.emailVerified) return res.json({ delivery: "verified" });
      const delivery = await issue(req.user, "verify");
      res.json({ delivery });
    },
    async verify(req, res) {
      await consume(req.body?.token, "verify", req.user.id);
      res.json({ ok: true });
    },
    forgot(req, res) {
      const email = normalizeEmail(req.body?.email);
      if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new HttpError(400, "INVALID_EMAIL", "Enter a valid email address.");
      }
      // Keep the response independent of account existence and provider latency.
      if (canSend(env, email)) background((async () => {
        const user = await db.prepare("SELECT id,email FROM users WHERE email=?").get(email);
        if (user) await issue(user, "reset");
      })());
      res.status(202).json({ ok: true, deliveryMode: mailMode(env) });
    },
    async reset(req, res) {
      const password = validateNewPassword(req.body?.password);
      await consume(req.body?.token, "reset", null, await hashPassword(password, config.bcryptRounds));
      res.json({ ok: true });
    },
  };
}
