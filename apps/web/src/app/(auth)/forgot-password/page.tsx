"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@wtflo/shared";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { FormError, TextField } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { api } from "@/lib/api";

export default function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<ForgotPasswordInput>({ resolver: zodResolver(forgotPasswordSchema) });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      await api("/auth/forgot-password", { method: "POST", body: values, workspace: false });
      setSentTo(values.email);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Request failed");
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">Reset your password</CardTitle>
        <CardDescription>
          {sentTo
            ? "Check your inbox."
            : "Enter your email and we'll send you a link to choose a new password."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {sentTo ? (
          <div className="flex flex-col gap-4 text-sm">
            <p>
              If an account exists for <strong>{sentTo}</strong>, a reset link is on its way. The link expires in 1 hour.
            </p>
            <Button asChild variant="outline">
              <Link href="/login">Back to sign in</Link>
            </Button>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate>
            <FieldGroup>
              <FormError message={error} />
              <TextField
                label="Email"
                type="email"
                autoComplete="email"
                autoFocus
                registration={form.register("email")}
                error={errors.email}
              />
              <Button type="submit" disabled={isSubmitting} className="w-full">
                {isSubmitting ? "Sending…" : "Send reset link"}
              </Button>
              <Link href="/login" className="text-center text-sm text-muted-foreground hover:text-foreground">
                Back to sign in
              </Link>
            </FieldGroup>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
