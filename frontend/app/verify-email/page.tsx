import { AccountAction } from "@/components/AccountLinks";

export const metadata = {
  title: "Verify email",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default function Page() {
  return <AccountAction mode="verify" />;
}
