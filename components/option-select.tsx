"use client";
import * as React from "react";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface SelectOption {
  value: string;
  label: React.ReactNode;
}

/**
 * Single-choice picker drawn with the app's own popup, so it matches the
 * filter menus instead of the browser's native <select>. Values are strings,
 * like a native <select>; "" is an ordinary value (e.g. "All beads").
 */
export function OptionSelect({
  value,
  onValueChange,
  options,
  disabled,
  className,
  heading,
  prefix,
  ...triggerProps
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  disabled?: boolean;
  /** Classes for the trigger button; merged over the default trigger styles. */
  className?: string;
  /** Title at the top of the popup, like the filter menus' heading. */
  heading?: string;
  /** Text shown inside the trigger before the value, e.g. "Sort". */
  prefix?: React.ReactNode;
  "aria-label"?: string;
  title?: string;
}) {
  return (
    <Select
      items={options}
      value={value}
      onValueChange={(next) => {
        // Re-picking the current item is not a change (as with a native
        // <select>), so it must not trigger a write such as `bd update`.
        if (next !== null && next !== value) onValueChange(next as string);
      }}
      disabled={disabled}
    >
      <SelectTrigger className={className} {...triggerProps}>
        {prefix}
        <SelectValue />
      </SelectTrigger>
      {/* Opens below the trigger, start-aligned, like the filter menus. Sized to
          its longest item (never narrower than the trigger); items wrap only
          past the cap, so long epic titles stay readable. */}
      <SelectContent
        className="w-max min-w-(--anchor-width) max-w-[min(560px,var(--available-width))]"
        align="start"
        alignItemWithTrigger={false}
      >
        <SelectGroup className="p-0">
          {heading && (
            <>
              <SelectLabel className="font-medium">{heading}</SelectLabel>
              <SelectSeparator />
            </>
          )}
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
