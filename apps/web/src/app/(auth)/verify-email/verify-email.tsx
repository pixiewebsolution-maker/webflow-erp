"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CircleCheckIcon, CircleXIcon, Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { keys } from "@/lib/queries";

type State = { status: "loading" } | { status: "done" } | { status: "error"; message: string };

export function VerifyEmail() {
  const token = useSearchParams().get("token");
  const qc = useQueryClient();
  const started = useRef(false);
  const [state, setState] = useState<State>(
    token ? { status: "loading" } : { status: "error", message: "This link is missing its token." },
  );

  useEffect(() => {
    // Tokens are single-use, so make sure the request only fires once.
    if (!token || started.current) return;
    started.current = true;
    api("/auth/verify-email", { method: "POST", body: { token }, workspace: false })
      .then(() => {
        setState({ status: "done" });
        void qc.invalidateQueries({ queryKey: keys.me });
      })
      .catch((e: unknown) =>
        setState({ status: "error", message: e instanceof Error ? e.message : "Verification failed" }),
      );
  }, [token, qc]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          {state.status === "loading" && <Loader2Icon className="size-5 animate-spin" />}
          {state.status === "done" && <CircleCheckIcon className="size-5 text-green-600" />}
          {state.status === "error" && <CircleXIcon className="size-5 text-destructive" />}
          {state.status === "loading" ? "Confirming your email…" : state.status === "done" ? "Email confirmed" : "Couldn't confirm email"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        {state.status === "error" && (
          <p className="text-muted-foreground">
            {state.message} You can request a new link from the banner in your dashboard.
          </p>
        )}
        {state.status !== "loading" && (
          <Button asChild className="w-full">
            <Link href="/app">Go to dashboard</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
