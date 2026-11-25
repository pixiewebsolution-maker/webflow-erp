"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/app/settings/workspace", label: "Workspace" },
  { href: "/app/settings/team", label: "Team" },
  { href: "/app/settings/pipelines", label: "Pipelines" },
  { href: "/app/settings/fields", label: "Fields" },
  { href: "/app/settings/tags", label: "Tags" },
  { href: "/app/settings/scoring", label: "Scoring" },
  { href: "/app/settings/integrations", label: "Integrations" },
  { href: "/app/settings/billing", label: "Billing" },
  { href: "/app/settings/profile", label: "Profile" },
];

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <>
      <PageHeader title="Settings" description="Manage your workspace, team, pipelines and account." />
      {/* contain:inline-size stops the tab row (and wide page content) from widening the page on phones;
          the tabs scroll sideways instead. */}
      <nav aria-label="Settings sections" className="overflow-x-auto [contain:inline-size] [scrollbar-width:none]">
        {/* Same pill toggle as the rest of the app: white pill, the open section in solid blue. */}
        <div className="flex w-max gap-1 rounded-full border border-border/70 bg-card p-1 shadow-card">
          {TABS.map((t) => {
            const active = pathname === t.href;
            return (
              <Link
                key={t.href}
                href={t.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                  active
                    ? "bg-primary text-primary-foreground shadow-card"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                {t.label}
              </Link>
            );
          })}
        </div>
      </nav>
      <div className="flex max-w-3xl flex-col gap-6 [contain:inline-size]">{children}</div>
    </>
  );
}
