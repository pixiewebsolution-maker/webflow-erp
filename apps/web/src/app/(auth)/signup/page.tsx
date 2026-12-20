"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { newPasswordSchema, signupStartSchema, type MeResponse } from "@wtflo/shared";
import { ArrowLeftIcon, CheckIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { FormError, TextField } from "@/components/form";
import { GoogleSignInButton } from "@/components/google-button";
import { LogoField } from "@/components/logo-field";
import { PasswordMatchTick, PasswordRules } from "@/components/password-rules";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { ApiError, api } from "@/lib/api";
import { trackPixel } from "@/lib/meta-pixel";
import { keys } from "@/lib/queries";
import { cn } from "@/lib/utils";

type Step = 1 | 2 | 3;
const STEPS = ["Your details", "Password", "Company"] as const;

const detailsSchema = signupStartSchema;
const passwordSchema = z
  .object({ password: newPasswordSchema, confirmPassword: z.string().min(1, "Confirm your password") })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Passwords don't match" });
const companySchema = z.object({ workspaceName: z.string().trim().min(2, "Enter your company name").max(100) });

type Details = z.infer<typeof detailsSchema>;
type Passwords = z.infer<typeof passwordSchema>;
type Company = z.infer<typeof companySchema>;

/**
 * Sign up in three steps:
 * 1. Name and email: saved straight away, so we keep the contact even if they stop here.
 * 2. Password and confirmation, with the rules as a live checklist.
 * 3. After "Start free trial": company name and logo. Creating the workspace starts the trial.
 */
/**
 * After "Continue with Google", the API sends new people here with ?google=<signed token>. Its
 * payload holds their Google name and email (readable; the server checks the signature when they
 * finish), so they skip straight to the company step.
 */
function readGoogleToken(token: string | null): { token: string; details: Details } | null {
  if (!token) return null;
  try {
    const p = JSON.parse(atob(token.split(".")[0]!.replace(/-/g, "+").replace(/_/g, "/"))) as { name?: string; email?: string };
    return p.email && p.name ? { token, details: { name: p.name, email: p.email } } : null;
  } catch {
    return null;
  }
}

export default function SignupPage() {
  // Reading the URL needs a Suspense boundary under Next 16 prerendering.
  return (
    <Suspense>
      <SignupFlow />
    </Suspense>
  );
}

function SignupFlow() {
  const params = useSearchParams();
  const [fromGoogle] = useState(() => readGoogleToken(params.get("google")));
  const [step, setStep] = useState<Step>(fromGoogle ? 3 : 1);
  const [details, setDetails] = useState<Details | null>(fromGoogle?.details ?? null);
  const [password, setPassword] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(
    params.get("google") && !fromGoogle ? "That Google sign-in didn't work. Please try again." : null,
  );
  const [googleToken, setGoogleToken] = useState<string | null>(fromGoogle?.token ?? null);
  // Once read, drop the Google token and prefilled email from the address bar, then report the page
  // view. This order matters: the pixel sends the page address to Meta. (DetailsStep has already
  // read the email: child effects run first.) Other parameters stay, as ad clicks are matched by them.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has("google") || url.searchParams.has("email")) {
      url.searchParams.delete("google");
      url.searchParams.delete("email");
      window.history.replaceState(null, "", url.pathname + url.search);
    }
    trackPixel("PageView");
  }, []);

  return (
    <Card data-auth-wide>
      <CardHeader className="gap-4">
        <Stepper step={step} />
        <div className="flex flex-col gap-1">
          <CardTitle className="text-xl">
            {step === 1 ? "Create your agency workspace" : step === 2 ? "Choose a password" : "Tell us about your company"}
          </CardTitle>
          <CardDescription>
            {step === 1
              ? "Start your 7-day free trial. No card needed: everything is unlocked from day one."
              : step === 2
                ? `Signing up as ${details?.email}.`
                : googleToken
                  ? `Signed in with Google as ${details?.email}. Your company name and logo appear in your dashboard.`
                  : "Your company name and logo appear in your dashboard. You can change them later."}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent>
        <FormError message={error} />
        {step === 1 && (
          <DetailsStep
            initial={details}
            onDone={(d) => {
              setError(null);
              setDetails(d);
              setStep(2);
            }}
          />
        )}
        {step === 2 && details && (
          <PasswordStep
            onBack={() => setStep(1)}
            onDone={(p) => {
              setError(null);
              setPassword(p);
              setStep(3);
            }}
          />
        )}
        {step === 3 && details && (password || googleToken) && (
          <CompanyStep
            details={details}
            password={password}
            googleToken={googleToken}
            onBack={() => {
              // Google users have no password step; going back starts over.
              if (googleToken) {
                setGoogleToken(null);
                setDetails(null);
                setStep(1);
              } else setStep(2);
            }}
            onEmailTaken={(message) => {
              setError(message);
              setStep(1);
            }}
          />
        )}
      </CardContent>
    </Card>
  );
}

function Stepper({ step }: { step: Step }) {
  return (
    <ol className="flex items-center gap-2" aria-label="Sign-up progress">
      {STEPS.map((label, i) => {
        const n = (i + 1) as Step;
        const done = n < step;
        const current = n === step;
        return (
          <li key={label} className="flex flex-1 items-center gap-2" aria-current={current ? "step" : undefined}>
            <span
              className={cn(
                "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-colors",
                done ? "bg-success text-white" : current ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground",
              )}
            >
              {done ? <CheckIcon className="size-3.5" strokeWidth={3} /> : n}
            </span>
            <span className={cn("hidden text-xs font-medium sm:inline", current ? "text-foreground" : "text-muted-foreground")}>
              {label}
            </span>
            {i < STEPS.length - 1 && <span className={cn("h-px flex-1", done ? "bg-success" : "bg-border")} />}
          </li>
        );
      })}
    </ol>
  );
}

function DetailsStep({ initial, onDone }: { initial: Details | null; onDone: (d: Details) => void }) {
  const [error, setError] = useState<string | null>(null);
  const form = useForm<Details>({ resolver: zodResolver(detailsSchema), defaultValues: initial ?? { name: "", email: "" } });
  const { errors, isSubmitting } = form.formState;

  // The marketing site's "Start free trial" box links here with ?email=... prefilled.
  useEffect(() => {
    if (initial) return;
    const email = new URLSearchParams(window.location.search).get("email");
    if (email) form.setValue("email", email.slice(0, 200));
  }, [form, initial]);

  const onSubmit = form.handleSubmit(async (values) => {
    setError(null);
    try {
      // Saves the name and email now, and tells us early if the email already has an account.
      await api("/auth/signup/start", { method: "POST", body: values, workspace: false });
      onDone(values);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <FormError message={error} />
        <GoogleSignInButton />
        <TextField label="Full name" autoComplete="name" autoFocus registration={form.register("name")} error={errors.name} />
        <TextField label="Email address" type="email" autoComplete="email" registration={form.register("email")} error={errors.email} />
        <Button type="submit" disabled={isSubmitting} className="w-full">
          {isSubmitting ? "Saving…" : "Next"}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          By continuing you agree to our{" "}
          <Link href="/terms" className="underline underline-offset-4">Terms</Link> and{" "}
          <Link href="/privacy" className="underline underline-offset-4">Privacy Policy</Link>.
        </p>
        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
            Sign in
          </Link>
        </p>
      </FieldGroup>
    </form>
  );
}

function PasswordStep({ onBack, onDone }: { onBack: () => void; onDone: (password: string) => void }) {
  const form = useForm<Passwords>({ resolver: zodResolver(passwordSchema), defaultValues: { password: "", confirmPassword: "" } });
  const { errors } = form.formState;
  const password = form.watch("password") ?? "";
  const confirm = form.watch("confirmPassword") ?? "";

  return (
    <form onSubmit={form.handleSubmit((v) => onDone(v.password))} noValidate>
      <FieldGroup>
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          autoFocus
          aria-describedby="signup-password-rules"
          registration={form.register("password")}
          error={errors.password}
        />
        <TextField
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          registration={form.register("confirmPassword")}
          error={errors.confirmPassword}
          trailing={<PasswordMatchTick value={password} confirm={confirm} />}
        />
        <div id="signup-password-rules" className="-mt-3">
          <PasswordRules value={password} />
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onBack}>
            <ArrowLeftIcon />
            Back
          </Button>
          <Button type="submit" className="flex-1">
            Start free trial
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}

function CompanyStep({
  details,
  password,
  googleToken,
  onBack,
  onEmailTaken,
}: {
  details: Details;
  password: string | null;
  googleToken: string | null;
  onBack: () => void;
  onEmailTaken: (message: string) => void;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [logo, setLogo] = useState<string | null>(null);
  const form = useForm<Company>({ resolver: zodResolver(companySchema), defaultValues: { workspaceName: "" } });
  const { errors, isSubmitting } = form.formState;
  const companyName = form.watch("workspaceName") ?? "";

  const onSubmit = form.handleSubmit(async ({ workspaceName }) => {
    setError(null);
    try {
      const me = googleToken
        ? await api<MeResponse>("/auth/signup/google", {
            method: "POST",
            body: { token: googleToken, workspaceName, logoUrl: logo },
            workspace: false,
          })
        : await api<MeResponse>("/auth/signup", {
            method: "POST",
            body: { ...details, password, workspaceName, logoUrl: logo },
            workspace: false,
          });
      trackPixel("CompleteRegistration");
      qc.setQueryData(keys.me, me);
      router.replace("/app");
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) onEmailTaken(e.message);
      else setError(e instanceof Error ? e.message : "Sign up failed");
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <FieldGroup>
        <FormError message={error} />
        <TextField
          label="Company name"
          autoComplete="organization"
          autoFocus
          registration={form.register("workspaceName")}
          error={errors.workspaceName}
        />
        <LogoField value={logo} onChange={setLogo} companyName={companyName} />
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onBack} disabled={isSubmitting}>
            <ArrowLeftIcon />
            Back
          </Button>
          <Button type="submit" disabled={isSubmitting} className="flex-1">
            {isSubmitting ? "Starting your trial…" : "Start my 7-day trial"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
