import { HelpArticle, helpMetadata } from "@/components/HelpPage";

export const metadata = helpMetadata("terms");

export default function Page() {
  return <HelpArticle slug="terms" />;
}
