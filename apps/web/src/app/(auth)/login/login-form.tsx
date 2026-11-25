"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { loginSchema, type LoginInput, type MeResponse } from "@wtflo/shared";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { FormError, TextField } from "@/components/form";
import { GoogleSignInButton } from "@/components/google-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { api } from "@/lib/api";
import { safeNext } from "@/lib/navigation";
import { keys } from "@/lib/queries";

// Demo login, prefilled when both are set (apps/web/.env.local). Leave them empty in production
// unless you really want a public demo account.
const DEMO_EMAIL = process.env.NEXT_PUBLIC_DEMO_EMAIL ?? "";
const DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD ?? "";
const DEMO = DEMO_EMAIL && DEMO_PASSWORD ? { email: DEMO_EMAIL, password: DEMO_PASSWORD } : null;

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const qc = useQueryClient();
  const next = safeNext(params.get("next"));
  // Google sign-in sends people back here with ?error=... when something goes wrong.
  const [error, setError] = useState<string | null>(() => params.get("error"));

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: DEMO ?? undefined,
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      const me = await api<MeResponse>("/auth/login", { method: "POST", body: values, workspace: false });
      qc.setQueryData(keys.me, me);
      router.replace(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Sign in failed");
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Sign in</CardTitle>
        <CardDescription>Welcome back. Sign in to your agency workspace.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate>
          <FieldGroup>
            <FormError message={error} />
            <GoogleSignInButton />
            {DEMO && (
              <p className="rounded-lg bg-primary-soft px-3 py-2.5 text-sm text-foreground">
                Demo account filled in. Press <span className="font-medium">Sign in</span> to explore.
              </p>
            )}
            <TextField
              label="Email"
              type="email"
              autoComplete="email"
              autoFocus={!DEMO}
              registration={form.register("email")}
              error={errors.email}
            />
            <div className="flex flex-col gap-2">
              <TextField
                label="Password"
                type="password"
                autoComplete="current-password"
                registration={form.register("password")}
                error={errors.password}
              />
              <Link href="/forgot-password" className="self-end text-sm text-muted-foreground hover:text-foreground">
                Forgot password?
              </Link>
            </div>
            <Button type="submit" disabled={isSubmitting} className="w-full" autoFocus={!!DEMO}>
              {isSubmitting ? "Signing in…" : "Sign in"}
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              New to Wtflo?{" "}
              <Link href="/signup" className="font-medium text-foreground underline-offset-4 hover:underline">
                Create an account
              </Link>
            </p>
          </FieldGroup>
        </form>
      </CardContent>
    </Card>
  );
}
