"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import type { BookingQuestion, PublicBookResult, PublicEventTypeResponse } from "@wtflo/shared";
import { ArrowLeftIcon, Loader2Icon } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Controller, useForm, type Control, type FieldErrors, type Resolver, type UseFormRegister } from "react-hook-form";
import { z } from "zod";
import { FormError } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api";
import { usePublicBook } from "@/lib/scheduling-queries";
import { Turnstile } from "./turnstile";

/** What the visitor typed; kept by the parent so going back to change the time loses nothing. */
export type BookingDraft = {
  name: string;
  email: string;
  phone: string;
  notes: string;
  /** Keyed "q_<question id>" so ids like "1" aren't read as array indexes by react-hook-form. */
  answers: Record<string, string>;
};

const answerKey = (q: BookingQuestion) => `q_${q.id}`;

function buildSchema(questions: BookingQuestion[]) {
  const answers = Object.fromEntries(
    questions.map((q) => {
      let field = z.string().trim().max(2000);
      if (q.required) field = field.min(1, "Required");
      return [answerKey(q), field];
    }),
  );
  return z.object({
    name: z.string().trim().min(1, "Please enter your name").max(120),
    email: z.string().trim().min(1, "Please enter your email").max(254).pipe(z.email("Enter a valid email")),
    phone: z.string().trim().max(40),
    notes: z.string().trim().max(2000),
    answers: z.object(answers),
  });
}

/** Step 3: invitee details, custom questions and the bot check. */
export function BookingForm({
  workspace,
  eventSlug,
  event,
  slot,
  timezone,
  draft,
  onBack,
  onBooked,
  onSlotTaken,
}: {
  workspace: string;
  eventSlug: string;
  event: PublicEventTypeResponse;
  slot: string;
  timezone: string;
  draft: BookingDraft | null;
  onBack: (draft: BookingDraft) => void;
  onBooked: (result: PublicBookResult, email: string) => void;
  /** 409: someone else just took this time. */
  onSlotTaken: (message: string, draft: BookingDraft) => void;
}) {
  const book = usePublicBook(workspace, eventSlug);
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  // Turnstile tokens are single use: remount the widget after every failed attempt.
  const [turnstileKey, setTurnstileKey] = useState(0);

  const schema = useMemo(() => buildSchema(event.questions), [event.questions]);
  const {
    register,
    control,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm<BookingDraft>({
    resolver: zodResolver(schema) as unknown as Resolver<BookingDraft>,
    defaultValues: draft ?? {
      name: "",
      email: "",
      phone: "",
      notes: "",
      answers: Object.fromEntries(event.questions.map((q) => [answerKey(q), ""])),
    },
  });

  // Start of this step: take the visitor (and screen readers) to the heading.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, []);

  async function submit(values: BookingDraft) {
    setFormError(null);
    if (event.turnstileSiteKey && !turnstileToken) {
      setFormError('Please complete the "I am human" check below.');
      return;
    }
    const answers: Record<string, string> = {};
    for (const q of event.questions) {
      const v = values.answers[answerKey(q)]?.trim();
      if (v) answers[q.id] = v;
    }
    try {
      const result = await book.mutateAsync({
        startAt: slot,
        timezone,
        name: values.name.trim(),
        email: values.email.trim(),
        phone: values.phone.trim() || null,
        notes: values.notes.trim() || null,
        answers,
        turnstileToken,
      });
      onBooked(result, values.email.trim());
    } catch (e) {
      setTurnstileToken(null);
      setTurnstileKey((k) => k + 1);
      if (e instanceof ApiError && e.status === 409) {
        onSlotTaken(e.message, getValues());
        return;
      }
      setFormError(e instanceof Error ? e.message : "Something went wrong. Please try again.");
    }
  }

  return (
    <form onSubmit={handleSubmit(submit)} noValidate aria-labelledby={headingId} className="flex flex-col gap-6">
      <div className="flex flex-col items-start gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={() => onBack(getValues())} className="-ml-2.5">
          <ArrowLeftIcon />
          Back
        </Button>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className="text-lg font-semibold tracking-tight outline-none">
          Enter your details
        </h2>
      </div>

      <FieldGroup>
        <TextInput label="Name" required error={errors.name?.message} autoComplete="name" {...register("name")} />
        <TextInput
          label="Email"
          required
          type="email"
          inputMode="email"
          autoComplete="email"
          error={errors.email?.message}
          {...register("email")}
        />
        <TextInput
          label="Phone"
          optional
          type="tel"
          autoComplete="tel"
          error={errors.phone?.message}
          {...register("phone")}
        />
        {event.questions.map((q) => (
          <QuestionField key={q.id} question={q} register={register} control={control} errors={errors} />
        ))}
        <NotesField register={register} error={errors.notes?.message} />
      </FieldGroup>

      {event.turnstileSiteKey && (
        <Turnstile key={turnstileKey} siteKey={event.turnstileSiteKey} onToken={setTurnstileToken} />
      )}

      <FormError message={formError} />

      <Button type="submit" size="lg" disabled={book.isPending} className="h-11 w-full sm:w-auto sm:self-start sm:px-6">
        {book.isPending && <Loader2Icon className="animate-spin" />}
        {book.isPending ? "Booking…" : "Confirm booking"}
      </Button>
    </form>
  );
}

function LabelText({ label, required, optional }: { label: string; required?: boolean; optional?: boolean }) {
  return (
    <>
      {label}
      {required && (
        <span className="text-destructive" aria-hidden>
          *
        </span>
      )}
      {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
    </>
  );
}

function TextInput({
  label,
  required,
  optional,
  error,
  ...props
}: { label: string; required?: boolean; optional?: boolean; error?: string } & React.ComponentProps<typeof Input>) {
  const id = useId();
  const errorId = useId();
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>
        <LabelText label={label} required={required} optional={optional} />
      </FieldLabel>
      <Input
        id={id}
        aria-required={required || undefined}
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        className="h-10"
        {...props}
      />
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </Field>
  );
}

function NotesField({ register, error }: { register: UseFormRegister<BookingDraft>; error?: string }) {
  const id = useId();
  const errorId = useId();
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>
        <LabelText label="Anything you'd like us to know?" optional />
      </FieldLabel>
      <Textarea
        id={id}
        rows={3}
        maxLength={2000}
        aria-invalid={!!error}
        aria-describedby={error ? errorId : undefined}
        {...register("notes")}
      />
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </Field>
  );
}

function QuestionField({
  question: q,
  register,
  control,
  errors,
}: {
  question: BookingQuestion;
  register: UseFormRegister<BookingDraft>;
  control: Control<BookingDraft>;
  errors: FieldErrors<BookingDraft>;
}) {
  const id = useId();
  const errorId = useId();
  const name = `answers.${answerKey(q)}` as const;
  const error = errors.answers?.[answerKey(q)]?.message;
  const a11y = {
    "aria-required": q.required || undefined,
    "aria-invalid": !!error,
    "aria-describedby": error ? errorId : undefined,
  };

  let input: React.ReactNode;
  if (q.type === "textarea") {
    input = <Textarea id={id} rows={3} maxLength={2000} {...a11y} {...register(name)} />;
  } else if (q.type === "select" && q.options?.length) {
    input = (
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <Select value={field.value || undefined} onValueChange={field.onChange} name={field.name}>
            <SelectTrigger id={id} ref={field.ref} onBlur={field.onBlur} className="h-10 w-full" {...a11y}>
              <SelectValue placeholder="Select an option" />
            </SelectTrigger>
            <SelectContent>
              {q.options!.map((o) => (
                <SelectItem key={o} value={o}>
                  {o}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      />
    );
  } else {
    input = <Input id={id} maxLength={2000} className="h-10" {...a11y} {...register(name)} />;
  }

  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>
        <LabelText label={q.label} required={q.required} optional={!q.required} />
      </FieldLabel>
      {input}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </Field>
  );
}
