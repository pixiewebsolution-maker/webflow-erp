import { LandingPage } from "@/components/landing-page";

/** Public homepage. Signed-in visitors never see it: proxy.ts sends them to /app. */
export default function RootPage() {
  return <LandingPage />;
}
