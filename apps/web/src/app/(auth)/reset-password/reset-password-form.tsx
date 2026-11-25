"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { newPasswordSchema } from "@wtflo/shared";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FormError, TextField } from "@/components/form";
import { PasswordMatchTick, PasswordRules } from "@/components/password-rules";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { api } from "@/lib/api";

const schema = z
  .object({
    password: newPasswordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

export function ResetPasswordForm() {
  const token = useSearchParams().get("token");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof schema>>({ resolver: zodResolver(schema), defaultValues: { password: "", confirm: "" } });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async ({ password }) => {
    setError(null);
    try {
      await api("/auth/reset-password", { method: "POST", body: { token, password }, workspace: false });
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Reset failed");
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Choose a new password</CardTitle>
        <CardDescription>
          {done ? "Your password has been changed." : "You'll be signed out on all other devices."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {!token ? (
          <div className="flex flex-col gap-4">
            <FormError message="This reset link is missing its token. Request a new one." />
            <Button asChild variant="outline">
              <Link href="/forgot-password">Request a new link</Link>
            </Button>
          </div>
        ) : done ? (
          <Button asChild className="w-full">
            <Link href="/login">Sign in</Link>
          </Button>
        ) : (
          <form onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <FormError message={error} />
              <TextField
                label="New password"
                type="password"
                autoComplete="new-password"
                autoFocus
                registration={form.register("password")}
                error={errors.password}
              />
              <TextField
                label="Confirm new password"
                type="password"
                autoComplete="new-password"
                registration={form.register("confirm")}
                error={errors.confirm}
                trailing={<PasswordMatchTick value={form.watch("password") ?? ""} confirm={form.watch("confirm") ?? ""} />}
              />
              <div className="-mt-3">
                <PasswordRules value={form.watch("password") ?? ""} />
              </div>
              <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting ? "Saving…" : "Save new password"}
              </Button>
            </FieldGroup>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
