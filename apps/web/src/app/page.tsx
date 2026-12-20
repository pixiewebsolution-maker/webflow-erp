import { LandingPage } from "@/components/landing-page";
import { PixelPageView } from "@/components/pixel-page-view";

/** Public homepage. Signed-in visitors never see it: proxy.ts sends them to /app. */
export default function RootPage() {
  return (
    <>
      <PixelPageView />
      <LandingPage />
    </>
  );
}
