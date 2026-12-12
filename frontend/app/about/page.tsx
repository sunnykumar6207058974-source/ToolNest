import { HelpArticle, helpMetadata } from "@/components/HelpPage";

export const metadata = helpMetadata("about");

export default function Page() {
  return <HelpArticle slug="about" />;
}
