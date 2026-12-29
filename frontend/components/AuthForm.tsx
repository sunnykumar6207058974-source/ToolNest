"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, AlertCircle, CheckCircle2, Loader2, LogOut } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { ApiError, sanitizeReturnTo } from "@/lib/api";

interface AuthFormProps {
  mode: "login" | "signup";
}

export function AuthForm({ mode }: AuthFormProps) {
  const isSignup = mode === "signup";
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, authenticated, loading: authLoading, login, register, logout } =
    useAuth();

  const rawNext = searchParams.get("next") ?? searchParams.get("returnTo");
  const returnTo = sanitizeReturnTo(rawNext, "/dashboard");
  const hasExplicitNext = Boolean(rawNext && returnTo !== "/dashboard");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [visible, setVisible] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    setError(null);

    if (isSignup && name.trim().length < 2) {
      setError("Enter your name (at least 2 characters).");
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (isSignup) {
        await register({ name: name.trim(), email: trimmedEmail, password });
      } else {
        await login({ email: trimmedEmail, password });
      }
      router.replace(returnTo);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(
          "Could not connect to ToolNest. Check your connection and try again."
        );
      }
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setIsSubmitting(true);
    try {
      await logout();
      router.refresh();
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchHref = hasExplicitNext
    ? `${isSignup ? "/login" : "/signup"}?next=${encodeURIComponent(returnTo)}`
    : isSignup
      ? "/login"
      : "/signup";

  return (
    <div className="rounded-2xl border border-[#B3AFA4]/60 bg-[#FAF9F6] p-5 shadow-[0_12px_32px_-20px_rgba(10,9,8,0.16)] sm:p-9">
      <div className="text-center">
        <span className="inline-flex rounded-full border border-[#B3AFA4]/55 bg-[#F2ECE0] px-3 py-1 font-mono text-[11px] font-medium tracking-[0.06em] text-[#5F778A] uppercase">
          {isSignup ? "Create Free Account" : "Account"}
        </span>
        <h1 className="mt-4 font-serif text-3xl font-normal tracking-[-0.025em] text-[#0A0908]">
          {isSignup ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-[#57524B]">
          {isSignup
            ? "Save your presets and access your files from any device."
            : "Sign in to access your ToolNest workspace, saved presets, and activity history."}
        </p>
      </div>

      {!authLoading && authenticated && user ? (
        <div className="mt-6 space-y-4 rounded-xl border border-[#614035]/35 bg-[#F2ECE0]/75 p-5">
          <div className="flex items-start gap-2.5 text-sm text-[#0A0908]">
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0 text-[#614035]"
              aria-hidden="true"
            />
            <div>
              <p className="font-medium">Signed in as {user.name}</p>
              <p className="mt-1 font-mono text-xs text-[#57524B]">{user.email}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <Link
              href={returnTo}
              className="rounded-full bg-[#0A0908] px-4 py-2 text-xs font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
            >
              {returnTo === "/dashboard" ? "Open Dashboard" : "Continue"}
            </Link>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#B3AFA4]/70 bg-[#FAF9F6] px-4 py-2 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#9C1F12]/50 hover:text-[#9C1F12] disabled:opacity-60"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              Log out
            </button>
          </div>
        </div>
      ) : (
        <>
          {error ? (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-lg border border-[#9C1F12]/40 bg-[#9C1F12]/6 px-3.5 py-2.5 text-xs text-[#9C1F12]"
            >
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-7 space-y-4" noValidate>
            {isSignup ? (
              <div>
                <label
                  htmlFor="signup-name"
                  className="block text-xs font-medium text-[#0A0908]"
                >
                  Full name
                </label>
                <input
                  id="signup-name"
                  type="text"
                  autoComplete="name"
                  disabled={isSubmitting}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Alex Morgan"
                  className="mt-1.5 w-full rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] px-3.5 py-2.5 text-base text-[#0A0908] placeholder:text-[#B3AFA4] focus:border-[#A56041] focus:ring-2 focus:ring-[#A56041]/20 focus:outline-none disabled:opacity-60"
                />
              </div>
            ) : null}

            <div>
              <label
                htmlFor={`${mode}-email`}
                className="block text-xs font-medium text-[#0A0908]"
              >
                Email address
              </label>
              <input
                id={`${mode}-email`}
                type="email"
                autoComplete="email"
                disabled={isSubmitting}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
                className="mt-1.5 w-full rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] px-3.5 py-2.5 text-base text-[#0A0908] placeholder:text-[#B3AFA4] focus:border-[#A56041] focus:ring-2 focus:ring-[#A56041]/20 focus:outline-none disabled:opacity-60"
              />
            </div>

            <div>
              <label
                htmlFor={`${mode}-password`}
                className="block text-xs font-medium text-[#0A0908]"
              >
                Password
              </label>
              <div className="relative mt-1.5">
                <input
                  id={`${mode}-password`}
                  type={visible ? "text" : "password"}
                  autoComplete={isSignup ? "new-password" : "current-password"}
                  disabled={isSubmitting}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder={
                    isSignup ? "At least 8 characters" : "Enter your password"
                  }
                  className="w-full pr-12 rounded-lg border border-[#B3AFA4]/75 bg-[#F4F4EF] px-3.5 py-2.5 text-base text-[#0A0908] placeholder:text-[#B3AFA4] focus:border-[#A56041] focus:ring-2 focus:ring-[#A56041]/20 focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => setVisible(!visible)}
                  className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded-lg text-[#614035]"
                >
                  {visible ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {!isSignup && <Link href="/forgot-password" className="inline-block text-sm text-[#614035] underline underline-offset-4">Forgot password?</Link>}
            {isSignup && <p className="text-sm leading-relaxed">By creating an account, you agree to our <Link href="/terms" className="underline">Terms</Link> and acknowledge the <Link href="/privacy" className="underline">Privacy Policy</Link>.</p>}
            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0A0908] px-4 py-2.5 text-sm font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  {isSignup ? "Creating account..." : "Signing in..."}
                </>
              ) : isSignup ? (
                "Create Account"
              ) : (
                "Sign in"
              )}
            </button>
          </form>

          <p className="mt-4 text-center text-[11px] text-[#57524B]">
            Signed-in image and PDF results save privately to your dashboard. Pro logo kits are shared with your team after your
            explicit confirmation.
          </p>
        </>
      )}

      {!authenticated && <p className="mt-6 border-t border-[#B3AFA4]/40 pt-5 text-center text-xs text-[#57524B]">
        {isSignup ? "Already have an account? " : "New to ToolNest? "}
        <Link
          href={switchHref}
          className="font-medium text-[#614035] underline decoration-[#A56041] underline-offset-4 hover:text-[#0A0908]"
        >
          {isSignup ? "Sign in" : "Create an account"}
        </Link>
      </p>}
    </div>
  );
}
