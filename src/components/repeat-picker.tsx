"use client";

import { Check, Repeat } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { inputBase } from "@/components/ui";
import { addDays, formatDate } from "@/lib/dates";
import {
  WEEKDAY_LONG, WEEKDAY_SHORT, describeRule, isoWeekday, nextInSeries, presetOf, presetRule, type MonthDay, type Preset, type RepeatRule,
} from "@/lib/recurrence";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const FREQ_UNITS = { daily: "day(s)", weekly: "week(s)", monthly: "month(s)", yearly: "year(s)" } as const;
const PRESETS: { key: Preset; label: string }[] = [
  { key: "none", label: "Doesn't repeat" },
  { key: "daily", label: "Daily" },
  { key: "weekly", label: "Weekly" },
  { key: "monthly", label: "Monthly" },
  { key: "yearly", label: "Yearly" },
  { key: "afterDays", label: "Days after…" },
  { key: "custom", label: "Custom…" },
];

/**
 * Repeat rule picker, like ClickUp's "Recurring". `anchor` is the date the
 * quick choices are based on (the task's due date, or a project's start).
 * With `name`, the rule is also posted with the surrounding form as JSON.
 */
export function RepeatPicker({ value, anchor, onChange, disabled, allowAfterDays = true, name, className = "" }: {
  value: RepeatRule | null;
  anchor: string;
  onChange?: (rule: RepeatRule | null) => void;
  disabled?: boolean;
  allowAfterDays?: boolean;
  name?: string;
  className?: string;
}) {
  const [rule, setRule] = useState<RepeatRule | null>(value);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<RepeatRule | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setRule(value), [value]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && (setOpen(false), setDraft(null));
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const commit = (r: RepeatRule | null) => {
    setRule(r);
    onChange?.(r);
    setOpen(false);
    setDraft(null);
  };
  const choose = (p: Preset) => {
    if (p === "none") return commit(null);
    if (p === "custom") return setDraft(rule && rule.freq !== "afterDays" ? rule : presetRule("weekly", anchor));
    if (p === "afterDays") {
      const n = Number(window.prompt("Create the next one how many days after completing this one?", rule?.freq === "afterDays" ? String(rule.interval) : "7"));
      if (Number.isInteger(n) && n >= 1 && n <= 365) commit(presetRule("afterDays", anchor, n));
      return;
    }
    commit(presetRule(p, anchor));
  };
  const current = presetOf(rule, anchor);

  return (
    <div ref={box} className={`relative ${className}`}>
      {name && <input type="hidden" name={name} value={rule ? JSON.stringify(rule) : ""} />}
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(!open)}
        className={`${inputBase} flex w-full items-center gap-2 text-left disabled:opacity-60`}
        aria-haspopup="dialog"
        aria-label="Repeat"
      >
        <Repeat size={14} className={rule ? "text-brand" : "text-muted"} />
        <span className={`min-w-0 flex-1 truncate ${rule ? "" : "text-muted"}`}>{describeRule(rule)}</span>
      </button>

      {open && (
        <div role="dialog" aria-label="Repeat" className="absolute left-0 top-full z-50 mt-1 w-[300px] rounded-xl border border-border bg-white p-1.5 shadow-xl">
          {!draft ? (
            PRESETS.filter((p) => allowAfterDays || p.key !== "afterDays").map((p) => (
              <button key={p.key} type="button" onClick={() => choose(p.key)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-background">
                {p.label}
                {current === p.key && <Check size={14} className="text-brand" />}
              </button>
            ))
          ) : (
            <CustomEditor draft={draft} setDraft={setDraft} anchor={anchor} onCancel={() => setDraft(null)} onSave={() => commit(draft)} />
          )}
        </div>
      )}
    </div>
  );
}

function CustomEditor({ draft, setDraft, anchor, onCancel, onSave }: { draft: RepeatRule; setDraft: (r: RepeatRule) => void; anchor: string; onCancel: () => void; onSave: () => void }) {
  const set = (patch: Partial<RepeatRule>) => setDraft({ ...draft, ...patch });
  const anchorDay = Number(anchor.slice(8, 10));
  const md: MonthDay = draft.monthDay ?? { type: "day", day: anchorDay };
  const freq = draft.freq === "afterDays" ? "daily" : draft.freq;

  // Preview the next few dates.
  const preview: string[] = [];
  let at = anchor;
  for (let i = 1; i <= 3; i++) {
    const n = nextInSeries(draft, at, i);
    if (!n) break;
    preview.push(formatDate(n, { weekday: "short", day: "numeric", month: "short", year: "numeric" }));
    at = n;
  }

  const sel = `${inputBase} py-1 text-sm`;
  return (
    <div className="space-y-3 p-2 text-sm">
      <div className="flex items-center gap-2">
        <span className="text-muted">Every</span>
        <input type="number" min={1} max={365} value={draft.interval} onChange={(e) => set({ interval: Math.max(1, Math.min(365, Number(e.target.value) || 1)) })} className={`${sel} w-16`} aria-label="Interval" />
        <select
          value={freq}
          onChange={(e) => {
            const f = e.target.value as RepeatRule["freq"];
            setDraft({
              freq: f,
              interval: draft.interval,
              ends: draft.ends,
              ...(f === "weekly" ? { weekdays: [isoWeekday(anchor)] } : {}),
              ...(f === "monthly" ? { monthDay: { type: "day", day: anchorDay } } : {}),
              ...(f === "yearly" ? { month: Number(anchor.slice(5, 7)), monthDay: { type: "day", day: anchorDay } } : {}),
            });
          }}
          className={`${sel} flex-1`}
          aria-label="Frequency"
        >
          {Object.entries(FREQ_UNITS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>

      {freq === "weekly" && (
        <div className="flex gap-1" role="group" aria-label="Days of the week">
          {[1, 2, 3, 4, 5, 6, 7].map((d) => {
            const on = draft.weekdays?.includes(d);
            return (
              <button
                key={d}
                type="button"
                title={WEEKDAY_LONG[d]}
                aria-pressed={on}
                onClick={() => {
                  const next = on ? (draft.weekdays ?? []).filter((x) => x !== d) : [...(draft.weekdays ?? []), d];
                  if (next.length) set({ weekdays: next.sort() });
                }}
                className={`h-8 flex-1 rounded-md text-xs font-medium ${on ? "bg-brand text-white" : "bg-background text-muted hover:text-foreground"}`}
              >
                {WEEKDAY_SHORT[d]!.slice(0, 2)}
              </button>
            );
          })}
        </div>
      )}

      {(freq === "monthly" || freq === "yearly") && (
        <div className="space-y-2">
          {freq === "yearly" && (
            <label className="flex items-center gap-2">
              <span className="w-10 text-muted">In</span>
              <select value={draft.month ?? Number(anchor.slice(5, 7))} onChange={(e) => set({ month: Number(e.target.value) })} className={`${sel} flex-1`} aria-label="Month">
                {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
              </select>
            </label>
          )}
          <label className="flex items-center gap-2">
            <span className="w-10 text-muted">On</span>
            <select
              value={md.type}
              onChange={(e) => {
                const t = e.target.value as MonthDay["type"];
                set({ monthDay: t === "day" ? { type: "day", day: anchorDay } : t === "nth" ? { type: "nth", n: 1, weekday: isoWeekday(anchor) } : { type: t } });
              }}
              className={`${sel} flex-1`}
              aria-label="Day of the month"
            >
              <option value="day">Day of the month</option>
              <option value="last">Last day of the month</option>
              <option value="lastWorking">Last working day</option>
              <option value="nth">A weekday (e.g. 2nd Tuesday)</option>
            </select>
          </label>
          {md.type === "day" && (
            <label className="flex items-center gap-2 pl-12">
              <span className="text-muted">Day</span>
              <input type="number" min={1} max={31} value={md.day} onChange={(e) => set({ monthDay: { type: "day", day: Math.max(1, Math.min(31, Number(e.target.value) || 1)) } })} className={`${sel} w-16`} aria-label="Day number" />
              {md.day > 28 && <span className="text-[11px] text-muted">(or the month&apos;s last day)</span>}
            </label>
          )}
          {md.type === "nth" && (
            <div className="flex gap-2 pl-12">
              <select value={md.n} onChange={(e) => set({ monthDay: { ...md, n: Number(e.target.value) as 1 | 2 | 3 | 4 | -1 } })} className={sel} aria-label="Which week">
                <option value={1}>First</option>
                <option value={2}>Second</option>
                <option value={3}>Third</option>
                <option value={4}>Fourth</option>
                <option value={-1}>Last</option>
              </select>
              <select value={md.weekday} onChange={(e) => set({ monthDay: { ...md, weekday: Number(e.target.value) } })} className={`${sel} flex-1`} aria-label="Weekday">
                {[1, 2, 3, 4, 5, 6, 7].map((d) => <option key={d} value={d}>{WEEKDAY_LONG[d]}</option>)}
              </select>
            </div>
          )}
        </div>
      )}

      <div className="space-y-1.5 border-t border-border pt-3">
        <span className="text-xs font-medium text-muted">Ends</span>
        <div className="flex items-center gap-2">
          <select
            value={draft.ends.type}
            onChange={(e) => {
              const t = e.target.value;
              set({ ends: t === "on" ? { type: "on", date: addDays(anchor, 364) } : t === "after" ? { type: "after", count: 12 } : { type: "never" } });
            }}
            className={`${sel} flex-1`}
            aria-label="Ends"
          >
            <option value="never">Never</option>
            <option value="on">On a date</option>
            <option value="after">After a number of times</option>
          </select>
          {draft.ends.type === "on" && <input type="date" value={draft.ends.date} onChange={(e) => e.target.value && set({ ends: { type: "on", date: e.target.value } })} className={sel} aria-label="End date" />}
          {draft.ends.type === "after" && (
            <input type="number" min={1} max={999} value={draft.ends.count} onChange={(e) => set({ ends: { type: "after", count: Math.max(1, Math.min(999, Number(e.target.value) || 1)) } })} className={`${sel} w-16`} aria-label="Number of times" />
          )}
        </div>
      </div>

      <div className="rounded-lg bg-background px-3 py-2 text-xs">
        <div className="font-medium">{describeRule(draft)}</div>
        <div className="mt-0.5 text-muted">{preview.length ? `Next: ${preview.join(" · ")}` : "No further dates"}</div>
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-lg border border-border px-3 py-1.5 text-xs">Back</button>
        <button type="button" onClick={onSave} className="rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white">Save</button>
      </div>
    </div>
  );
}
