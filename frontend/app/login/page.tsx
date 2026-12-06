import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";

export const metadata: Metadata = {
  title: "Login",
  description: "Sign in to access your ToolNest saved presets and workspace history.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function LoginPage() {
  return (
    <main className="border-b border-[#B3AFA4]/35 bg-[#F4F4EF] py-16 sm:py-24">
      <div className="mx-auto max-w-md px-5 sm:px-6">
        <Suspense fallback={null}>
          <AuthForm mode="login" />
        </Suspense>
      </div>
    </main>
  );
}
