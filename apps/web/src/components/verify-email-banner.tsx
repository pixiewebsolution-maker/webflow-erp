"use client";

import { MailWarningIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

export function VerifyEmailBanner({ email }: { email: string }) {
  const [sending, setSending] = useState(false);

  async function resend() {
    setSending(true);
    try {
      await api("/auth/resend-verification", { method: "POST", workspace: false });
      toast.success(`Confirmation email sent to ${email}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't send email");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-3 border-b bg-warning-soft px-4 py-2.5 text-sm text-foreground md:px-8">
      <MailWarningIcon className="size-4 shrink-0 text-warning" />
      <span className="flex-1">Please confirm your email address. We sent a link to {email}.</span>
      <Button size="sm" variant="outline" onClick={resend} disabled={sending}>
        {sending ? "Sending…" : "Resend email"}
      </Button>
    </div>
  );
}
