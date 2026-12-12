import { AccountAction } from "@/components/AccountLinks";

export const metadata = {
  title: "Reset password",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export default function Page() {
  return <AccountAction mode="reset" />;
}
