"use client";

import * as React from "react";
import {
  clampNumericValue,
  sanitizeNumericDraft,
} from "@/lib/numeric-input";
import { cn } from "@/lib/utils";
import { Input, type InputProps } from "./input";

export interface NumericInputProps
  extends Omit<InputProps, "type" | "value" | "defaultValue" | "onChange"> {
  value: string;
  onValueChange: (nextRaw: string) => void;
  allowDecimal?: boolean;
  min?: number;
  max?: number;
  clampOnBlur?: boolean;
  onCommitValue?: (value: number) => void;
  invalid?: boolean;
}

/**
 * String-buffered numeric input that lets users clear the field completely ("")
 * and type any number without snapping back to 1 on every keystroke.
 */
export const NumericInput = React.forwardRef<HTMLInputElement, NumericInputProps>(
  (
    {
      value,
      onValueChange,
      allowDecimal = false,
      min,
      max,
      clampOnBlur = false,
      onCommitValue,
      invalid = false,
      className,
      onBlur,
      ...props
    },
    ref
  ) => {
    const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
      const cleaned = sanitizeNumericDraft(event.target.value, { allowDecimal });
      onValueChange(cleaned);
    };

    const handleBlur = (event: React.FocusEvent<HTMLInputElement>) => {
      const trimmed = value.trim();
      if (trimmed !== "" && trimmed !== ".") {
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed)) {
          const committed = clampOnBlur
            ? clampNumericValue(parsed, {
                min,
                max,
                integer: !allowDecimal,
              })
            : parsed;
          if (clampOnBlur && String(committed) !== value) {
            onValueChange(String(committed));
          }
          onCommitValue?.(committed);
        }
      }
      onBlur?.(event);
    };

    return (
      <Input
        ref={ref}
        type="text"
        inputMode={allowDecimal ? "decimal" : "numeric"}
        autoComplete="off"
        aria-invalid={invalid ? "true" : undefined}
        value={value}
        onChange={handleChange}
        onBlur={handleBlur}
        className={cn("min-w-[84px] font-mono tabular-nums", className)}
        {...props}
      />
    );
  }
);
NumericInput.displayName = "NumericInput";
