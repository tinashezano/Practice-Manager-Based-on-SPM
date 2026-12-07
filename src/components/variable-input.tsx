"use client";

import { Braces } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NAME_VARIABLES, hasVariables, renderName, type NameContext } from "@/lib/name-vars";

/**
 * A name field that takes {{variables}}: an "Insert variable" menu that adds
 * one at the cursor, and a live preview of the name for `preview` (e.g. the
 * task's due date). Saves on blur through `onCommit`; with `name`, it's also
 * posted with its form.
 */
export function VariableInput({ defaultValue, onCommit, preview, name, placeholder, disabled, className = "", inputClassName = "", compact = false, allowEmpty = false, ariaLabel, menuContext }: {
  defaultValue: string;
  onCommit?: (value: string) => void;
  preview?: NameContext | null;
  /** Shows each variable's value in the menu (e.g. for this client) without the preview line. */
  menuContext?: NameContext | null;
  name?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  inputClassName?: string;
  /** Small menu button and no preview line (for table rows); the preview shows on hover. */
  compact?: boolean;
  /** Save an empty value too (for optional fields). */
  allowEmpty?: boolean;
  ariaLabel?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const cursor = useRef<number | null>(null);
  useEffect(() => setValue(defaultValue), [defaultValue]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const shown = preview && hasVariables(value) ? renderName(value, preview) : null;
  const commit = (v: string) => (allowEmpty || v.trim()) && v !== defaultValue && onCommit?.(v);
  const insert = (key: string) => {
    const at = cursor.current ?? value.length;
    // Exactly at the cursor, so "FY" + {{fy}} gives "FY2026".
    const spaced = `{{${key}}}`;
    const next = value.slice(0, at) + spaced + value.slice(at);
    setValue(next);
    setOpen(false);
    commit(next);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(at + spaced.length, at + spaced.length);
    });
  };

  return (
    <div ref={box} className={`relative ${className}`}>
      <div className="flex items-center gap-1">
        <input
          ref={input}
          name={name}
          value={value}
          disabled={disabled}
          placeholder={placeholder}
          aria-label={ariaLabel}
          title={shown ? `Shows as: ${shown}` : undefined}
          onChange={(e) => setValue(e.target.value)}
          onSelect={(e) => (cursor.current = e.currentTarget.selectionStart)}
          onBlur={(e) => {
            cursor.current = e.target.selectionStart;
            commit(e.target.value);
          }}
          className={`min-w-0 flex-1 ${inputClassName}`}
        />
        {!disabled && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpen(!open)}
            title="Insert a variable, e.g. the month or year"
            aria-label="Insert variable"
            className={`flex shrink-0 items-center gap-1 rounded-md border border-border text-muted hover:border-brand hover:text-brand ${compact ? "h-7 w-7 justify-center" : "h-8 px-2 text-xs"}`}
          >
            <Braces size={13} /> {!compact && "Variable"}
          </button>
        )}
      </div>
      {!compact && shown && <p className="mt-1 truncate px-1 text-xs text-muted">Shows as: <span className="font-medium text-foreground">{shown}</span></p>}
      {open && (
        <div role="menu" className="absolute right-0 top-full z-50 mt-1 max-h-80 w-[min(26rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-border bg-white p-1.5 shadow-xl">
          {NAME_VARIABLES.map((v) => (
            <button key={v.key} type="button" role="menuitem" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(v.key)} className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-background">
              <span>{v.label}{!(preview ?? menuContext) && v.example && ` (${v.example})`}</span>
              {(preview ?? menuContext) && <span className="shrink-0 text-xs text-muted">{renderName(`{{${v.key}}}`, (preview ?? menuContext)!)}</span>}
            </button>
          ))}
          <p className="border-t border-border px-2.5 pb-1 pt-2 text-[11px] text-muted">Variables fill in from the date. Unknown ones are left as typed.</p>
        </div>
      )}
    </div>
  );
}
