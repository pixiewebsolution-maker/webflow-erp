"use client";

import { useMemo } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

function allTimezones(): string[] {
  try {
    return Intl.supportedValuesOf("timeZone");
  } catch {
    return ["UTC"];
  }
}

/**
 * Chrome lists some zones by their old names (Asia/Calcutta, not Asia/Kolkata), so people can't
 * find them. Show the current name instead; the stored value stays what the browser gave.
 */
const RENAMED: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata (India)",
  "Asia/Kolkata": "Asia/Kolkata (India)",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Saigon": "Asia/Ho Chi Minh",
  "Asia/Rangoon": "Asia/Yangon",
  "Europe/Kiev": "Europe/Kyiv",
  "Atlantic/Faeroe": "Atlantic/Faroe",
};

const label = (tz: string) => RENAMED[tz] ?? tz.replaceAll("_", " ");

export function TimezoneSelect({
  id,
  value,
  onChange,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (tz: string) => void;
  disabled?: boolean;
}) {
  const zones = useMemo(() => {
    const list = allTimezones();
    const withValue = list.includes(value) ? list : [value, ...list];
    return withValue.toSorted((a, b) => label(a).localeCompare(label(b)));
  }, [value]);

  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue placeholder="Select timezone" />
      </SelectTrigger>
      <SelectContent className="max-h-72">
        {zones.map((tz) => (
          <SelectItem key={tz} value={tz}>
            {label(tz)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
