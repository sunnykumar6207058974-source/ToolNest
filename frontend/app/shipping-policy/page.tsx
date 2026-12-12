import { HelpArticle, helpMetadata } from "@/components/HelpPage";

export const metadata = helpMetadata("shipping-policy");

export default function Page() {
  return <HelpArticle slug="shipping-policy" />;
}
