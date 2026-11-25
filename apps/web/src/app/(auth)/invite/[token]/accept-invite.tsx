"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { newPasswordSchema, type InvitationLookupResponse, type MeResponse } from "@wtflo/shared";
import { Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FormError, TextField } from "@/components/form";
import { PasswordRules } from "@/components/password-rules";
import { rememberWorkspace } from "@/components/workspace-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { api, ApiError } from "@/lib/api";
import { keys } from "@/lib/queries";

const newAccountSchema = z.object({
  name: z.string().trim().min(1, "Required").max(100),
  password: newPasswordSchema,
});

export function AcceptInvite() {
  const { token } = useParams<{ token: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  const lookup = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => api<InvitationLookupResponse>(`/invitations/lookup/${token}`, { workspace: false }),
    retry: false,
  });
  const me = useQuery({
    queryKey: keys.me,
    queryFn: () => api<MeResponse>("/me", { workspace: false }),
    retry: false,
  });
  const signedIn = me.isSuccess;

  const form = useForm<z.infer<typeof newAccountSchema>>({ resolver: zodResolver(newAccountSchema) });
  const { errors, isSubmitting } = form.formState;

  async function accept(body: { name?: string; password?: string } = {}) {
    setError(null);
    setAccepting(true);
    try {
      const { workspaceId } = await api<{ workspaceId: string }>("/invitations/accept", {
        method: "POST",
        body: { token, ...body },
        workspace: false,
      });
      rememberWorkspace(workspaceId);
      await qc.invalidateQueries({ queryKey: keys.me });
      router.replace("/app");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't accept the invitation");
      setAccepting(false);
    }
  }

  if (lookup.isPending || me.isPending) {
    return (
      <Card>
        <CardContent className="flex justify-center py-10">
          <Loader2Icon className="size-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  if (lookup.isError || lookup.data.expired) {
    const message =
      lookup.isError && lookup.error instanceof ApiError
        ? lookup.error.message
        : "This invitation has expired. Ask your teammate to send a new one.";
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-xl">Invitation unavailable</CardTitle>
          <CardDescription>{message}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" className="w-full">
            <Link href="/login">Go to sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const inv = lookup.data;
  const loginHref = `/login?next=${encodeURIComponent(`/invite/${token}`)}`;
  const wrongAccount = signedIn && me.data.email !== inv.email;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Join {inv.workspaceName}</CardTitle>
        <CardDescription>
          You&apos;ve been invited as <strong>{inv.role.toLowerCase()}</strong> ({inv.email}).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup>
          <FormError message={error} />
          {signedIn && !wrongAccount && (
            <Button className="w-full" disabled={accepting} onClick={() => accept()}>
              {accepting ? "Joining…" : `Join ${inv.workspaceName}`}
            </Button>
          )}
          {wrongAccount && (
            <>
              <FormError
                message={`You're signed in as ${me.data.email}. Sign in as ${inv.email} to accept this invitation.`}
              />
              <Button
                variant="outline"
                className="w-full"
                onClick={async () => {
                  await api("/auth/logout", { method: "POST", workspace: false });
                  qc.removeQueries({ queryKey: keys.me });
                  // Invitee already has an account: sign in as them. Otherwise show the sign-up form here.
                  if (inv.hasAccount) router.push(loginHref);
                  else await me.refetch();
                }}
              >
                Switch account
              </Button>
            </>
          )}
          {!signedIn && inv.hasAccount && (
            <Button asChild className="w-full">
              <Link href={loginHref}>Sign in to accept</Link>
            </Button>
          )}
          {!signedIn && !inv.hasAccount && (
            <form onSubmit={form.handleSubmit((v) => accept(v))} noValidate>
              <FieldGroup>
                <TextField
                  label="Your name"
                  autoComplete="name"
                  autoFocus
                  registration={form.register("name")}
                  error={errors.name}
                />
                <TextField
                  label="Choose a password"
                  type="password"
                  autoComplete="new-password"
                  registration={form.register("password")}
                  error={errors.password}
                />
                <div className="-mt-3">
                  <PasswordRules value={form.watch("password") ?? ""} />
                </div>
                <Button type="submit" className="w-full" disabled={isSubmitting || accepting}>
                  {accepting ? "Creating account…" : "Create account and join"}
                </Button>
              </FieldGroup>
            </form>
          )}
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
