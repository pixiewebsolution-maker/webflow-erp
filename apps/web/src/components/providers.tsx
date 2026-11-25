"use client";

import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError } from "@/lib/api";

/** Any 401 inside the dashboard means the session ended: send the user to sign in. */
function handleAuthError(error: unknown) {
  if (error instanceof ApiError && error.status === 401 && (window.location.pathname.startsWith("/app") || window.location.pathname.startsWith("/admin"))) {
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    // A full page load on purpose: it wipes all in-memory state from the ended session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/login?next=${next}`);
  }
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => {
    // 402 = the free trial ended (maybe just now): refresh the plan so the app switches to limited mode.
    const onError = (error: unknown) => {
      handleAuthError(error);
      if (error instanceof ApiError && error.status === 402) void qc.invalidateQueries({ queryKey: ["billing"] });
    };
    const qc: QueryClient =
      new QueryClient({
        queryCache: new QueryCache({ onError }),
        mutationCache: new MutationCache({ onError }),
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: (count, error) =>
              !(error instanceof ApiError && error.status < 500) && count < 2,
          },
        },
      });
    return qc;
  });

  return (
    <QueryClientProvider client={client}>
      <TooltipProvider>{children}</TooltipProvider>
      <Toaster position="top-right" />
    </QueryClientProvider>
  );
}
