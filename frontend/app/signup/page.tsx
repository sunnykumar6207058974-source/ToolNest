import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";

export const metadata: Metadata = {
  title: "Create Account",
  description: "Create a free ToolNest account to sync reusable image presets and privacy-safe activity history.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function SignupPage() {
  return (
    <main className="border-b border-[#B3AFA4]/35 bg-[#F4F4EF] py-16 sm:py-24">
      <div className="mx-auto max-w-md px-5 sm:px-6">
        <Suspense fallback={null}>
          <AuthForm mode="signup" />
        </Suspense>
      </div>
    </main>
  );
}
