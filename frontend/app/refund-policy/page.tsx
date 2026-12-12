import { HelpArticle, helpMetadata } from "@/components/HelpPage";

export const metadata = helpMetadata("refund-policy");

export default function Page() {
  return <HelpArticle slug="refund-policy" />;
}
