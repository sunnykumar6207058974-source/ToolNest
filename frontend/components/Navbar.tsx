"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOut, Menu, User, X } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { BrandLogoLink } from "@/components/BrandMark";

const NAV_LINKS = [
  { label: "Home", href: "/" },
  { label: "Workflows", href: "/workflows" },
  { label: "All Tools", href: "/tools" },
  { label: "Dashboard", href: "/dashboard" },
  { label: "Pricing", href: "/pricing" },
  { label: "Pro", href: "/pro" },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, authenticated, loading, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const isActive = (href: string) => {
    if (href === "/") {
      return pathname === "/";
    }
    if (href === "/tools") {
      return pathname === "/tools";
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const handleLogout = async () => {
    if (loggingOut) {
      return;
    }
    setLoggingOut(true);
    try {
      await logout();
      setMobileOpen(false);
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <header className="sticky top-0 z-50 border-b border-[#B3AFA4]/35 bg-[#F2ECE0]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
        <BrandLogoLink />

        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
          {NAV_LINKS.map((link) => {
            const active = isActive(link.href);
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 ${
                  active
                    ? "bg-[#FAF9F6] text-[#0A0908] shadow-[0_1px_4px_rgba(10,9,8,0.06)]"
                    : "text-[#57524B] hover:text-[#0A0908]"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2.5 lg:flex">
          {loading ? (
            <span
              aria-hidden="true"
              className="h-8 w-36 rounded-full border border-[#B3AFA4]/35 bg-[#FAF9F6]/60"
            />
          ) : authenticated && user ? (
            <>
              <Link
                href="/dashboard"
                className="inline-flex max-w-[170px] items-center gap-1.5 rounded-full border border-[#B3AFA4]/65 bg-[#FAF9F6] px-3.5 py-1.5 text-xs font-medium text-[#0A0908] transition-colors hover:border-[#A56041]"
              >
                <User className="h-3.5 w-3.5 shrink-0 text-[#614035]" aria-hidden="true" />
                <span className="truncate">{user.name}</span>
              </Link>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-[#57524B] transition-colors hover:bg-[#FAF9F6] hover:text-[#9C1F12] disabled:opacity-60"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                Log out
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-full px-3 py-1.5 text-sm font-medium text-[#57524B] transition-colors hover:text-[#0A0908]"
              >
                Login
              </Link>
              <Link
                href="/signup"
                className="rounded-full bg-[#0A0908] px-4 py-1.5 text-sm font-medium text-[#F4F4EF] transition-colors duration-150 hover:bg-[#614035] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A56041]"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#B3AFA4]/60 bg-[#FAF9F6] text-[#0A0908] transition-colors hover:border-[#614035]/50 lg:hidden"
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
        >
          {mobileOpen ? (
            <X className="h-4 w-4" strokeWidth={1.75} />
          ) : (
            <Menu className="h-4 w-4" strokeWidth={1.75} />
          )}
        </button>
      </div>

      {mobileOpen ? (
        <div className="border-t border-[#B3AFA4]/40 bg-[#F2ECE0] px-5 py-4 lg:hidden">
          <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
            {NAV_LINKS.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                    active
                      ? "bg-[#FAF9F6] text-[#0A0908]"
                      : "text-[#57524B] hover:bg-[#FAF9F6]/70 hover:text-[#0A0908]"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>

          {authenticated && user ? (
            <div className="mt-4 space-y-2.5 border-t border-[#B3AFA4]/40 pt-4">
              <div className="flex items-center justify-between rounded-xl border border-[#B3AFA4]/55 bg-[#FAF9F6] px-3.5 py-2.5 text-xs">
                <span className="truncate font-medium text-[#0A0908]">
                  {user.name}
                </span>
                <span className="ml-2 truncate font-mono text-[11px] text-[#57524B]">
                  {user.email}
                </span>
              </div>
              <button
                type="button"
                disabled={loggingOut}
                onClick={handleLogout}
                className="flex w-full items-center justify-center gap-1.5 rounded-full border border-[#B3AFA4]/70 bg-[#FAF9F6] px-3.5 py-2 text-sm font-medium text-[#9C1F12] transition-colors hover:border-[#9C1F12]/50"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                Log out
              </button>
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-[#B3AFA4]/40 pt-4">
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-center rounded-full border border-[#B3AFA4]/70 bg-[#FAF9F6] px-3.5 py-2 text-sm font-medium text-[#0A0908] transition-colors hover:border-[#614035]"
              >
                Login
              </Link>
              <Link
                href="/signup"
                onClick={() => setMobileOpen(false)}
                className="flex items-center justify-center rounded-full bg-[#0A0908] px-3.5 py-2 text-sm font-medium text-[#F4F4EF] transition-colors hover:bg-[#614035]"
              >
                Get Started
              </Link>
            </div>
          )}
        </div>
      ) : null}
    </header>
  );
}
