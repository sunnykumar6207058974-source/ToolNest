import { HelpArticle, helpMetadata } from "@/components/HelpPage";

export const metadata = helpMetadata("support");

export default function Page() {
  return <HelpArticle slug="support" />;
}
