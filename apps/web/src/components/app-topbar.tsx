"use client";

import { useQueryClient } from "@tanstack/react-query";
import type { MeResponse } from "@wtflo/shared";
import { LayoutDashboardIcon, LogOutIcon, MoonIcon, SettingsIcon, UserIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { initials } from "@/components/app-sidebar";
import { LeadSearch } from "@/components/lead-search";
import { NotificationsBell } from "@/components/notifications-bell";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/api";
import { setAppearance, useIsDark } from "@/lib/appearance";

/** Avatar in the top-right corner; opens a menu with the user's name, settings, dark mode and log out. */
function UserMenu({ me }: { me: MeResponse }) {
  const qc = useQueryClient();
  const router = useRouter();
  const dark = useIsDark();

  async function logOut() {
    await api("/auth/logout", { method: "POST", workspace: false }).catch(() => undefined);
    router.replace("/login");
    qc.clear();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        aria-label={`Account menu for ${me.name}`}
      >
        <Avatar className="size-9 transition-shadow hover:ring-2 hover:ring-primary/20">
          <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary">{initials(me.name)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-64">
        <DropdownMenuLabel className="flex items-center gap-3 py-2 font-normal">
          <Avatar className="size-9">
            <AvatarFallback className="bg-primary-soft text-xs font-semibold text-primary">
              {initials(me.name)}
            </AvatarFallback>
          </Avatar>
          <div className="grid min-w-0 leading-tight">
            <span className="truncate text-sm font-medium text-foreground">{me.name}</span>
            <span className="truncate text-xs text-muted-foreground">{me.email}</span>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/app/settings/profile">
            <UserIcon />
            Profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/app/settings/workspace">
            <SettingsIcon />
            Settings
          </Link>
        </DropdownMenuItem>
        {me.isPlatformAdmin && (
          <DropdownMenuItem asChild>
            <Link href="/admin">
              <LayoutDashboardIcon />
              Admin dashboard
            </Link>
          </DropdownMenuItem>
        )}
        {/* Keeps the menu open so the switch visibly flips. */}
        <DropdownMenuItem
          onSelect={(e) => {
            e.preventDefault();
            setAppearance({ theme: dark ? "light" : "dark" });
          }}
        >
          <MoonIcon />
          Dark mode
          <Switch checked={dark} tabIndex={-1} aria-hidden className="pointer-events-none ml-auto" />
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={logOut}>
          <LogOutIcon />
          Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Top bar of the signed-in app: sidebar toggle, lead search, notifications and the account menu. */
export function AppTopbar({ me }: { me: MeResponse | null }) {
  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b bg-background/90 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/80 md:px-8">
      <SidebarTrigger className="-ml-1.5 size-8 shrink-0 text-muted-foreground hover:text-foreground" />
      <LeadSearch />
      <div className="ml-auto flex shrink-0 items-center gap-1.5">
        {me ? (
          <>
            <NotificationsBell />
            <UserMenu me={me} />
          </>
        ) : (
          <Skeleton className="size-9 rounded-full" aria-hidden />
        )}
      </div>
    </header>
  );
}
