"use client";

import {
  CalendarDaysIcon,
  CheckIcon,
  ChevronsUpDownIcon,
  HomeIcon,
  KanbanSquareIcon,
  Link2Icon,
  ListChecksIcon,
  PlusIcon,
  UsersIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";
import { CreateWorkspaceDialog } from "@/components/create-workspace-dialog";
import { useWorkspaceContext } from "@/components/workspace-context";
import { WorkspaceLogo } from "@/components/workspace-logo";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";

export const NAV = [
  { href: "/app", label: "Home", icon: HomeIcon, exact: true },
  { href: "/app/board", label: "Board", icon: KanbanSquareIcon },
  { href: "/app/leads", label: "Leads", icon: UsersIcon },
  { href: "/app/calendar", label: "Calendar", icon: CalendarDaysIcon },
  { href: "/app/booking-pages", label: "Booking pages", icon: Link2Icon },
  { href: "/app/tasks", label: "Tasks", icon: ListChecksIcon },
];

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

/** The company's logo and name once they've added a logo; Wtflo's own mark otherwise. */
function SidebarBrand() {
  const { workspace } = useWorkspaceContext();
  if (workspace?.logoUrl) {
    return (
      <>
        <WorkspaceLogo name={workspace.name} logoUrl={workspace.logoUrl} />
        <span className="truncate text-[15px] group-data-[collapsible=icon]:hidden">{workspace.name}</span>
      </>
    );
  }
  return (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">
        W
      </span>
      <span className="truncate text-[15px] group-data-[collapsible=icon]:hidden">Wtflo CRM</span>
    </>
  );
}

export function AppSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-3 px-3 pt-4 pb-2 group-data-[collapsible=icon]:px-2">
        <Link
          href="/app"
          className="flex h-8 items-center gap-2.5 rounded-lg px-1 font-semibold tracking-tight outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring group-data-[collapsible=icon]:px-0"
        >
          <SidebarBrand />
        </Link>
      </SidebarHeader>
      <SidebarContent className="gap-1 px-1">
        {/* Reading the URL needs a Suspense boundary under Next 16 prerendering; the fallback has no active item. */}
        <Suspense fallback={<NavLinks pathname="" />}>
          <CurrentNavLinks />
        </Suspense>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}

function CurrentNavLinks() {
  return <NavLinks pathname={usePathname()} />;
}

function NavLinks({ pathname }: { pathname: string }) {
  const isActive = (href: string, exact?: boolean) =>
    exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <>
      <SidebarGroup>
        <SidebarGroupLabel>Main menu</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu className="gap-0.5">
            {NAV.map((item) => (
              <SidebarMenuItem key={item.href}>
                <SidebarMenuButton
                  asChild
                  isActive={isActive(item.href, item.exact)}
                  tooltip={item.label}
                  className="h-9 gap-3 px-3 text-sidebar-muted-foreground [&_svg]:size-[18px]"
                >
                  <Link href={item.href}>
                    <item.icon />
                    <span>{item.label}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </>
  );
}

/** Hidden for now (one agency per account). Render it in the sidebar header to bring it back. */
export function WorkspaceSwitcher() {
  const { workspace, workspaces, switchWorkspace } = useWorkspaceContext();
  const [creating, setCreating] = useState(false);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="h-12 border border-sidebar-border px-2 shadow-card data-[state=open]:bg-sidebar-accent group-data-[collapsible=icon]:border-0 group-data-[collapsible=icon]:shadow-none"
            >
              <div className="flex aspect-square size-8 items-center justify-center rounded-md bg-primary-soft text-xs font-semibold text-primary">
                {workspace ? initials(workspace.name) : "W"}
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">{workspace?.name ?? "Loading…"}</span>
                <span className="truncate text-xs text-muted-foreground capitalize">
                  {workspace?.role.toLowerCase()}
                </span>
              </div>
              <ChevronsUpDownIcon className="ml-auto text-subtle-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-56" align="start">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Workspaces</DropdownMenuLabel>
            {workspaces.map((w) => (
              <DropdownMenuItem key={w.id} onSelect={() => switchWorkspace(w.id)}>
                <span className="truncate">{w.name}</span>
                {w.id === workspace?.id && <CheckIcon className="ml-auto" />}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setCreating(true)}>
              <PlusIcon />
              New workspace
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <CreateWorkspaceDialog open={creating} onOpenChange={setCreating} />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
