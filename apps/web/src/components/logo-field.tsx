"use client";

import { logoUrlSchema } from "@wtflo/shared";
import { ImageUpIcon, LinkIcon, XIcon } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** Shrinks an uploaded image to at most 256px and returns it as a WebP data: URL (small enough to store). */
async function toSmallDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const webp = canvas.toDataURL("image/webp", 0.9);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
}

/** Logo: upload an image, or paste an image link. Optional. */
export function LogoField({
  value,
  onChange,
  companyName,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
  companyName: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const urlId = useId();
  const [mode, setMode] = useState<"upload" | "url">("upload");
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [broken, setBroken] = useState(false);
  const initials =
    companyName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]!.toUpperCase())
      .join("") || "W";

  async function pick(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!/^image\/(png|jpeg|webp|gif|svg\+xml)$/.test(file.type)) return setError("Use a PNG, JPG, WebP or SVG image.");
    // Max 2 MB per upload (the image is then shrunk to 256px before saving).
    if (file.size > 2 * 1024 * 1024) return setError("That image is over 2 MB. Choose a smaller file.");
    try {
      setBroken(false);
      onChange(await toSmallDataUrl(file));
    } catch {
      setError("Couldn't read that image. Try another file.");
    }
  }

  function applyUrl(v: string) {
    setUrl(v);
    setBroken(false);
    const trimmed = v.trim();
    if (!trimmed) {
      setError(null);
      return onChange(null);
    }
    const ok = logoUrlSchema.safeParse(trimmed).success;
    setError(ok ? null : "Use a full https:// link to an image.");
    onChange(ok ? trimmed : null);
  }

  return (
    <Field data-invalid={!!error}>
      <div className="flex items-center justify-between gap-2">
        <FieldLabel htmlFor={mode === "url" ? urlId : undefined}>
          Logo <span className="font-normal text-muted-foreground">(optional)</span>
        </FieldLabel>
        <div className="flex rounded-full border border-border/70 p-0.5 text-xs">
          {(["upload", "url"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => {
                setMode(m);
                setError(null);
              }}
              className={cn(
                "rounded-full px-2.5 py-1 font-medium transition-colors",
                mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {m === "upload" ? "Upload" : "Image link"}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-4 rounded-xl border border-border/70 bg-canvas/50 p-3">
        {/* Preview, as it will look in the dashboard. */}
        <span className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary text-lg font-bold text-primary-foreground">
          {value && !broken ? (
            // eslint-disable-next-line @next/next/no-img-element -- user logo, any host or a data: URL
            <img src={value} alt="Logo preview" className="size-full bg-white object-contain" onError={() => setBroken(true)} />
          ) : (
            initials
          )}
        </span>
        {mode === "upload" ? (
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              className="hidden"
              onChange={(e) => {
                void pick(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
              <ImageUpIcon />
              {value ? "Change image" : "Upload image"}
            </Button>
            {value && (
              <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
                <XIcon />
                Remove
              </Button>
            )}
            <span className="w-full text-xs text-muted-foreground">PNG, JPG, WebP or SVG, up to 2 MB. Square works best.</span>
          </div>
        ) : (
          <div className="relative min-w-0 flex-1">
            <LinkIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id={urlId}
              type="url"
              inputMode="url"
              placeholder="https://yourcompany.com/logo.png"
              value={url}
              onChange={(e) => applyUrl(e.target.value)}
              className="pl-9"
            />
          </div>
        )}
      </div>
      {broken && !error && <p className="text-xs text-warning">That link doesn&apos;t load as an image. Check the address.</p>}
      <FieldError errors={error ? [{ message: error }] : undefined} />
    </Field>
  );
}
