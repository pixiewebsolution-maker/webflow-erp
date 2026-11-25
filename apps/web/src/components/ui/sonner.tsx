"use client"

import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { useIsDark } from "@/lib/appearance"

/**
 * Pop-up messages: a plain card (surface colour, thin border, soft shadow) with colour only on the
 * icon, so success/error read at a glance without a loud coloured block.
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const dark = useIsDark()

  return (
    <Sonner
      theme={dark ? "dark" : "light"}
      className="toaster group"
      gap={10}
      // Just below the top bar, so pop-ups never cover the bell or the avatar.
      offset={{ top: 76, right: 24 }}
      mobileOffset={{ top: 72 }}
      icons={{
        success: <CircleCheckIcon className="size-[18px] text-success" />,
        info: <InfoIcon className="size-[18px] text-primary" />,
        warning: <TriangleAlertIcon className="size-[18px] text-warning" />,
        error: <OctagonXIcon className="size-[18px] text-destructive" />,
        loading: <Loader2Icon className="size-[18px] animate-spin text-muted-foreground" />,
      }}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "group/toast flex w-[var(--width)] items-start gap-3 rounded-xl border border-border bg-popover p-3.5 pr-4 text-popover-foreground shadow-pop font-sans",
          icon: "mt-px flex size-[18px] shrink-0 items-center justify-center",
          content: "flex min-w-0 flex-1 flex-col gap-0.5",
          title: "text-sm font-medium leading-snug",
          description: "text-[13px] leading-snug text-muted-foreground",
          actionButton:
            "ml-auto shrink-0 self-center rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:bg-primary-hover",
          cancelButton:
            "shrink-0 self-center rounded-md bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground",
          closeButton:
            "absolute -top-1.5 -left-1.5 flex size-5 items-center justify-center rounded-full border border-border bg-popover text-muted-foreground hover:text-foreground",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
