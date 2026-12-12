"use client";

import Link from "next/link";
import { useState } from "react";
import { MailCheck, KeyRound } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuth } from "./AuthProvider";

const button = "inline-flex min-h-11 items-center justify-center rounded-full bg-[#614035] px-5 py-2 text-sm font-medium text-white hover:bg-[#40261b] focus-visible:outline-2 focus-visible:outline-offset-4 disabled:opacity-60";
const field = "mt-2 w-full rounded-xl border border-[#B3AFA4] bg-white px-4 py-3 text-base focus:outline-2 focus:outline-[#614035]";
const link = "text-sm text-[#614035] underline underline-offset-4 hover:text-black";

export function EmailStatus() {
  const { user, refreshSession } = useAuth();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  if (!user) return null;
  if (user.emailVerified) return <p className="flex items-center gap-2 text-sm text-[#34553f]"><MailCheck size={18} /> Email verified</p>;

  async function send() {
    setBusy(true);
    try {
      const { delivery } = await apiFetch<{ delivery: string }>("/api/auth/resend-verification", { method: "POST" });
      if (delivery === "verified") await refreshSession();
      setNotice(delivery === "submitted" ? "Check your inbox and spam folder. The link expires in 24 hours." :
        delivery === "recent" ? "Check your latest email, or try again in one minute." :
        delivery === "manual" ? "Email delivery is limited during testing. You can still use your dashboard." :
        "We couldn’t send the link. Please try again later.");
    } catch { setNotice("Couldn’t request a link. Please try again later."); }
    finally { setBusy(false); }
  }
  return <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B3AFA4]/60 bg-[#F2ECE0] p-5">
    <div className="min-w-0">
      <h2 className="font-serif text-xl">Confirm your email</h2>
      <p className="text-sm [overflow-wrap:anywhere]">{user.email}</p>
      {notice && <p role="status" className="mt-2 text-sm">{notice} <Link href="/support" className={link}>Get help</Link></p>}
    </div>
    <button type="button" className={button} disabled={busy} onClick={send}>{busy ? "Requesting…" : "Send verification link"}</button>
  </section>;
}

const titles = { forgot: "Forgot your password?", reset: "Choose a new password", verify: "Verify your email" };

export function AccountAction({ mode }: { mode: keyof typeof titles }) {
  const { user, loading, refreshSession } = useAuth();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState("");
  const [error, setError] = useState("");
  const verify = mode === "verify";
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const values = new FormData(event.currentTarget);
    const token = new URLSearchParams(location.hash.slice(1)).get("token");
    if (mode !== "forgot" && !token) return setError("Open the complete link in your latest email.");
    if (mode === "reset" && values.get("password") !== values.get("confirm")) return setError("The passwords don’t match.");
    setBusy(true);
    try {
      if (mode === "forgot") {
        const data = await apiFetch<{ deliveryMode: string }>("/api/auth/forgot-password", { method: "POST", body: { email: values.get("email") } });
        setResult(data.deliveryMode === "public" ? "If an account matches, check your inbox and spam folder for a link valid for 30 minutes." :
          "Email delivery is limited during testing. Only eligible accounts can receive a reset link. Contact support if you need help.");
      } else {
        await apiFetch(verify ? "/api/auth/verify-email" : "/api/auth/reset-password", {
          method: "POST", body: verify ? { token } : { token, password: values.get("password") },
        });
        history.replaceState(null, "", location.pathname);
        await refreshSession();
        setResult(verify ? "Your email is verified." : "Your password has changed. Sign in again on each device.");
      }
    } catch (e) { setError(e instanceof ApiError ? e.message : "Please try again in a moment."); }
    finally { setBusy(false); }
  }
  return <main className="bg-[#F4F4EF] px-5 py-16 sm:py-24">
    <section className="mx-auto max-w-md space-y-5 rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-7 sm:p-9">
      {verify ? <MailCheck size={30}/> : <KeyRound size={30}/>}
      <h1 className="font-serif text-3xl">{titles[mode]}</h1>
      {result ? <p role="status">{result}</p> : verify && !user ?
        <p>{loading ? "Checking your session…" : "Sign in with the address that received the message, then reopen the email link."}</p> :
        <form onSubmit={submit} className="space-y-5 text-sm">
          {mode === "forgot" && <label className="block">Email address<input className={field} name="email" type="email" required autoComplete="email" maxLength={254}/></label>}
          {verify && <p className="[overflow-wrap:anywhere]">Confirm that {user?.email} belongs to you.</p>}
          {mode === "reset" && <>
            <label className="block">New password<input className={field} type="password" autoComplete="new-password" name="password" required minLength={8} maxLength={72}/></label>
            <label className="block">Confirm new password<input className={field} type="password" autoComplete="new-password" name="confirm" required minLength={8} maxLength={72}/></label>
            <p>Use at least 8 characters. This signs you out on all devices.</p>
          </>}
          {error && <p role="alert" className="text-red-800">{error}</p>}
          <button className={button} type="submit" disabled={busy}>{busy ? "Please wait…" : verify ? "Confirm email" : mode === "reset" ? "Reset password" : "Request reset link"}</button>
        </form>}
      <div className="flex flex-wrap gap-4">
        {mode === "reset" && !result && <Link className={link} href="/forgot-password">Request a new link</Link>}
        <Link className={link} href={verify && user ? "/dashboard" : "/login"}>{verify && user ? "Dashboard" : "Sign in"}</Link>
        <Link className={link} href="/support">Get help</Link>
      </div>
    </section>
  </main>;
}
