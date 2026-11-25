"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { logoUrlSchema, type WorkspaceResponse } from "@wtflo/shared";
import { getCountries } from "libphonenumber-js";
import { ChevronsUpDownIcon } from "lucide-react";
import { useEffect, useId, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { TextField } from "@/components/form";
import { LogoField } from "@/components/logo-field";
import { TimezoneSelect } from "@/components/timezone-select";
import { useIsAdmin } from "@/components/workspace-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useUpdateWorkspace, useWorkspace } from "@/lib/queries";

const schema = z.object({
  name: z.string().trim().min(2, "Use at least 2 characters").max(100),
  logoUrl: logoUrlSchema.nullable(),
  timezone: z.string().min(1),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/, "Use a 3-letter code like USD, INR or AED"),
  country: z.string().nullable(),
  agentsSeeOwnLeadsOnly: z.boolean(),
});
type Values = z.infer<typeof schema>;

function toValues(w: WorkspaceResponse): Values {
  return {
    name: w.name,
    logoUrl: w.logoUrl,
    timezone: w.timezone,
    currency: w.currency,
    country: w.country,
    agentsSeeOwnLeadsOnly: w.agentsSeeOwnLeadsOnly,
  };
}

export default function WorkspaceSettingsPage() {
  const workspace = useWorkspace();
  if (!workspace.data) {
    return <Skeleton className="h-80 w-full rounded-xl" />;
  }
  return <WorkspaceForm workspace={workspace.data} />;
}

function WorkspaceForm({ workspace }: { workspace: WorkspaceResponse }) {
  const isAdmin = useIsAdmin();
  const update = useUpdateWorkspace();
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: toValues(workspace),
  });
  const timezoneId = useId();
  const countryId = useId();
  const visibilityId = useId();
  const { errors, isDirty } = form.formState;

  // Reset when switching workspaces.
  useEffect(() => {
    form.reset(toValues(workspace));
  }, [workspace, form]);

  const onSubmit = form.handleSubmit(async (values) => {
    try {
      const saved = await update.mutateAsync({ ...values, currency: values.currency.toUpperCase() });
      form.reset(toValues(saved));
      toast.success("Workspace saved");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't save");
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <Card>
        <CardHeader>
          <CardTitle>Workspace</CardTitle>
          <CardDescription>
            {isAdmin ? "Basic details for your agency." : "Only owners and admins can change these settings."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <fieldset disabled={!isAdmin}>
            <FieldGroup>
              <TextField label="Agency name" registration={form.register("name")} error={errors.name} />
              <LogoField
                value={form.watch("logoUrl") ?? null}
                onChange={(v) => form.setValue("logoUrl", v, { shouldDirty: true })}
                companyName={form.watch("name") ?? ""}
              />
              <Field>
                <FieldLabel htmlFor={timezoneId}>Timezone</FieldLabel>
                <Controller
                  control={form.control}
                  name="timezone"
                  render={({ field }) => (
                    <TimezoneSelect id={timezoneId} value={field.value} onChange={field.onChange} disabled={!isAdmin} />
                  )}
                />
                <FieldDescription>Used for booking pages and reports.</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor={countryId}>Country</FieldLabel>
                <Controller
                  control={form.control}
                  name="country"
                  render={({ field }) => (
                    <CountrySelect id={countryId} value={field.value} onChange={field.onChange} disabled={!isAdmin} />
                  )}
                />
                <FieldDescription>Phone numbers without a country code are read as this country.</FieldDescription>
              </Field>
              <TextField
                label="Currency"
                maxLength={3}
                className="uppercase"
                description="Used for lead values and conversion events sent to Meta."
                registration={form.register("currency")}
                error={errors.currency}
              />
              <Field>
                <FieldLabel>Booking link prefix</FieldLabel>
                <code className="rounded-md bg-muted px-3 py-2 text-sm break-all">/book/{workspace.slug}</code>
              </Field>
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor={visibilityId}>Agents only see leads assigned to them</FieldLabel>
                  <FieldDescription>
                    When off, agents can see every lead. Owners and admins always see all leads.
                  </FieldDescription>
                </FieldContent>
                <Controller
                  control={form.control}
                  name="agentsSeeOwnLeadsOnly"
                  render={({ field }) => (
                    <Switch
                      id={visibilityId}
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      disabled={!isAdmin}
                    />
                  )}
                />
              </Field>
            </FieldGroup>
          </fieldset>
        </CardContent>
        {isAdmin && (
          <CardFooter className="justify-end">
            <Button type="submit" disabled={!isDirty || update.isPending}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
          </CardFooter>
        )}
      </Card>
    </form>
  );
}

/** Country names in English, sorted, for every country libphonenumber knows. */
function useCountries() {
  return useMemo(() => {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames(["en"], { type: "region" });
    } catch {
      // Very old browsers: fall back to the codes.
    }
    return getCountries()
      .map((code) => ({ code: code as string, name: names?.of(code) ?? code }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, []);
}

/** Searchable country picker (ISO 3166 alpha-2 codes), with a "None" option. */
function CountrySelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id?: string;
  value: string | null;
  onChange: (code: string | null) => void;
  disabled?: boolean;
}) {
  const countries = useCountries();
  const [open, setOpen] = useState(false);
  const selected = value ? countries.find((c) => c.code === value) : undefined;

  const pick = (code: string | null) => {
    onChange(code);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="w-full justify-between font-normal"
        >
          <span className={value ? "truncate" : "truncate text-muted-foreground"}>
            {selected ? selected.name : (value ?? "None")}
          </span>
          <ChevronsUpDownIcon className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search countries…" />
          <CommandList>
            <CommandEmpty>No matching country</CommandEmpty>
            <CommandGroup>
              <CommandItem value="none" data-checked={!value} onSelect={() => pick(null)}>
                None
              </CommandItem>
              {countries.map((c) => (
                <CommandItem
                  key={c.code}
                  value={`${c.name} ${c.code}`}
                  data-checked={c.code === value}
                  onSelect={() => pick(c.code)}
                >
                  <span className="truncate">{c.name}</span>
                  <span className="text-xs text-muted-foreground">{c.code}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
