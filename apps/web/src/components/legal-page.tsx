import Link from "next/link";
import { Logo } from "@/components/logo";

/** The legal entity that runs Wtflo CRM, as on its Certificate of Incorporation. Used by /privacy and /terms. */
export const COMPANY = {
  product: "Wtflo CRM",
  legalName: "PIXIE WEBS LLP",
  llpin: "ADB-1524",
  address: "14/1244 A, Moolamkuzhi, Mattancherry, Kochi, Ernakulam, Kerala 682002, India",
  email: "pixiewebs01@gmail.com",
  site: "https://crm.wtflo.com",
} as const;

export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto w-full max-w-3xl px-4 py-4">
        <Logo />
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">Last updated: {updated}</p>
        </div>
        <div className="flex flex-col gap-4 text-sm leading-relaxed [&_h2]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc">
          {children}
        </div>
      </main>
      <footer className="mx-auto w-full max-w-3xl px-4 py-6 text-sm text-muted-foreground">
        <Link href="/" className="hover:text-foreground">Back to home</Link>
      </footer>
    </div>
  );
}
