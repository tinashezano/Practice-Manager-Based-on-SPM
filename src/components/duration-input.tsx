"use client";

import { useEffect, useRef } from "react";

/**
 * Hours and minutes, typed in two boxes ("1 h 30 min") and saved as total
 * minutes when you leave the pair. Minutes over 59 roll into hours (90 min →
 * 1 h 30). Both empty clears it. Never saves when nothing changed.
 */
export function DurationInput({
  minutes,
  onSave,
  disabled,
  compact = false,
  className = "",
  inputClassName = "",
  label = "Estimate",
}: {
  minutes: number | null;
  onSave: (minutes: number | null) => void;
  disabled?: boolean;
  /** Smaller boxes for table rows. */
  compact?: boolean;
  className?: string;
  inputClassName?: string;
  label?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const hRef = useRef<HTMLInputElement>(null);
  const mRef = useRef<HTMLInputElement>(null);
  const saved = useRef(minutes);
  useEffect(() => {
    saved.current = minutes;
    show(minutes);
  }, [minutes]);

  function show(total: number | null) {
    if (hRef.current) hRef.current.value = total ? String(Math.floor(total / 60)) : "";
    if (mRef.current) mRef.current.value = total ? String(total % 60) : "";
  }

  function commit() {
    const hText = hRef.current?.value.trim() ?? "";
    const mText = mRef.current?.value.trim() ?? "";
    let total: number | null = null;
    if (hText || mText) {
      // Allow "1,5" or "1.5" hours too.
      const h = Number(hText.replace(",", ".") || 0);
      const m = Number(mText.replace(",", ".") || 0);
      total = Number.isFinite(h) && Number.isFinite(m) ? Math.max(0, Math.round(h * 60 + m)) : saved.current;
      if (total === 0) total = null;
    }
    show(total);
    if (total === saved.current) return;
    saved.current = total;
    onSave(total);
  }

  const w = compact ? "w-11 py-1" : "w-16";
  return (
    <div
      ref={box}
      className={`flex items-center gap-1.5 ${className}`}
      // Save once focus leaves both boxes (moving from hours to minutes doesn't save).
      onBlur={(e) => !box.current?.contains(e.relatedTarget as Node) && commit()}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    >
      <input ref={hRef} type="text" inputMode="decimal" defaultValue={minutes ? Math.floor(minutes / 60) : ""} placeholder="0" disabled={disabled} aria-label={`${label} hours`} className={`${inputClassName} ${w} text-right`} />
      <span className="text-xs text-muted">h</span>
      <input ref={mRef} type="text" inputMode="numeric" defaultValue={minutes ? minutes % 60 : ""} placeholder="0" disabled={disabled} aria-label={`${label} minutes`} className={`${inputClassName} ${w} text-right`} />
      <span className="text-xs text-muted">min</span>
    </div>
  );
}
