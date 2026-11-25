"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { newPasswordSchema, type MeResponse } from "@wtflo/shared";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { AppearanceSettings } from "@/components/appearance-settings";
import { TextField } from "@/components/form";
import { PasswordMatchTick, PasswordRules } from "@/components/password-rules";
import { TimezoneSelect } from "@/components/timezone-select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useChangePassword, useMe, useUpdateMe } from "@/lib/queries";

const profileSchema = z.object({
  name: z.string().trim().min(1, "Required").max(100),
  timezone: z.string().min(1),
});

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Required"),
    newPassword: newPasswordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords don't match" });

export default function ProfilePage() {
  const me = useMe();
  if (!me.data) return <Skeleton className="h-80 w-full rounded-xl" />;
  return (
    <>
      <ProfileForm me={me.data} />
      <AppearanceSettings />
      <PasswordForm />
    </>
  );
}

function ProfileForm({ me }: { me: MeResponse }) {
  const update = useUpdateMe();
  const form = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    defaultValues: { name: me.name, timezone: me.timezone },
  });

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await update.mutateAsync(values);
      form.reset({ name: saved.name, timezone: saved.timezone });
      toast.success("Profile saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save");
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>Your personal details. Your timezone is used for your calendar.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <TextField label="Name" registration={form.register("name")} error={form.formState.errors.name} />
            <Field>
              <FieldLabel htmlFor="profile-email">Email</FieldLabel>
              <Input id="profile-email" value={me.email} disabled readOnly />
            </Field>
            <Field>
              <FieldLabel htmlFor="profile-timezone">Timezone</FieldLabel>
              <Controller
                control={form.control}
                name="timezone"
                render={({ field }) => <TimezoneSelect id="profile-timezone" value={field.value} onChange={field.onChange} />}
              />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" disabled={!form.formState.isDirty || update.isPending}>
            {update.isPending ? "Saving…" : "Save profile"}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

function PasswordForm() {
  const change = useChangePassword();
  const form = useForm<z.infer<typeof passwordSchema>>({ resolver: zodResolver(passwordSchema) });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit(async ({ currentPassword, newPassword }) => {
    try {
      await change.mutateAsync({ currentPassword, newPassword });
      form.reset({ currentPassword: "", newPassword: "", confirm: "" });
      toast.success("Password changed. Other devices have been signed out.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't change password");
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <Card>
        <CardHeader>
          <CardTitle>Password</CardTitle>
          <CardDescription>Changing your password signs you out on other devices.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <TextField
              label="Current password"
              type="password"
              autoComplete="current-password"
              registration={form.register("currentPassword")}
              error={errors.currentPassword}
            />
            <TextField
              label="New password"
              type="password"
              autoComplete="new-password"
              registration={form.register("newPassword")}
              error={errors.newPassword}
            />
            <TextField
              label="Confirm new password"
              type="password"
              autoComplete="new-password"
              registration={form.register("confirm")}
              error={errors.confirm}
              trailing={<PasswordMatchTick value={form.watch("newPassword") ?? ""} confirm={form.watch("confirm") ?? ""} />}
            />
            <div className="-mt-3">
              <PasswordRules value={form.watch("newPassword") ?? ""} />
            </div>
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" disabled={change.isPending}>
            {change.isPending ? "Saving…" : "Change password"}
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}
