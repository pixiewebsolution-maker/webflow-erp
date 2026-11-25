import { redirect } from "next/navigation";

/**
 * No public landing page for now. proxy.ts already sends signed-out visitors to /login;
 * this sends everyone else into the app. The old page lives in components/landing-page.tsx.
 */
export default function RootPage() {
  redirect("/app");
}
