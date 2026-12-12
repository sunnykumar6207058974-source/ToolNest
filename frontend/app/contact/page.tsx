import { HelpArticle, helpMetadata } from "@/components/HelpPage";

export const metadata = helpMetadata("contact");

export default function Page() {
  return <HelpArticle slug="contact" />;
}
