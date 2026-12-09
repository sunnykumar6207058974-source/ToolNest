"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { apiFetch } from "@/lib/api";

const inputClass =
  "mt-2 w-full min-w-0 rounded-xl border border-[#B3AFA4] bg-[#FAF9F6] px-3 py-3 text-base text-[#0A0908]";

export function ProInterestForm() {
  const [busy, setBusy] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await apiFetch("/api/pro-interest", {
        method: "POST",
        body: {
          email: data.get("email"),
          useCase: data.get("useCase"),
          feature: data.get("feature"),
          consent: data.get("consent") === "on",
        },
      });
      setComplete(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not save your request. Please try again."
      );
    } finally {
      setBusy(false);
    }
  }

  if (complete) {
    return (
      <div
        role="status"
        className="rounded-2xl border border-[#614035]/30 bg-[#F2ECE0] p-7"
      >
        <h3 className="font-serif text-3xl">Your interest is registered.</h3>
        <p className="mt-3 text-base leading-relaxed text-[#57524B]">
          Thank you for helping shape Pro. No payment or subscription was
          created. You can keep using the free tools and Image Pack Studio.
        </p>
        <Link
          href="/tools/image-pack"
          className="mt-5 inline-block rounded-full bg-[#0A0908] px-5 py-3 text-sm text-[#FAF9F6]"
        >
          Try Image Pack Studio
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <label className="block text-sm font-medium">
        Email address
        <input
          required
          type="email"
          name="email"
          autoComplete="email"
          maxLength={254}
          placeholder="you@yourbusiness.com"
          className={inputClass}
        />
      </label>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          What do you work on?
          <span className="relative block">
            <select
              required
              name="useCase"
              defaultValue="shop"
              className={`${inputClass} appearance-none pr-9`}
            >
              <option value="shop">Online store / products</option>
              <option value="creator">Content / social media</option>
              <option value="agency">Client / agency work</option>
              <option value="other">Something else</option>
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-4 h-4 w-4"
            />
          </span>
        </label>

        <label className="block text-sm font-medium">
          Most useful Pro feature
          <span className="relative block">
            <select
              required
              name="feature"
              defaultValue="recipes"
              className={`${inputClass} appearance-none pr-9`}
            >
              <option value="recipes">Recipes across devices</option>
              <option value="brand-kits">Reusable logo brand kits</option>
              <option value="team-library">Shared team libraries</option>
              <option value="automation">Repeat workflow automation</option>
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-4 h-4 w-4"
            />
          </span>
        </label>
      </div>

      <label className="flex items-start gap-3 text-sm leading-relaxed text-[#57524B]">
        <input
          required
          type="checkbox"
          name="consent"
          className="mt-1 h-4 w-4 shrink-0 accent-[#614035]"
        />
        <span>
          I agree to be contacted about ToolNest Pro early access using this
          email. My email and selections will be saved for that purpose.{" "}
          <Link href="/privacy#early-access" className="text-[#614035] underline">
            How this information is used
          </Link>
          .
        </span>
      </label>

      {error && (
        <p role="alert" className="text-sm text-[#9C1F12]">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="w-full rounded-full bg-[#614035] px-6 py-3 text-base font-medium text-[#FAF9F6] hover:bg-[#0A0908] disabled:opacity-50"
      >
        {busy ? "Saving your interest…" : "Register interest in Pro"}
      </button>
      <p className="text-sm text-[#57524B]">
        No payment details or subscription required to share workflow feedback.
      </p>
    </form>
  );
}
