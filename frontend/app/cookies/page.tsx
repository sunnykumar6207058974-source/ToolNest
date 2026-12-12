import { HelpArticle, helpMetadata } from "@/components/HelpPage";

export const metadata = helpMetadata("cookies");

export default function Page() {
  return <HelpArticle slug="cookies" />;
}
