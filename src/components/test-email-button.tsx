"use client";

import { useState, useTransition } from "react";
import { sendTestEmail } from "@/app/(app)/settings/integrations/email-actions";
import { Button } from "@/components/ui";

export function TestEmailButton() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="secondary" disabled={pending} onClick={() => start(async () => {
        const r = await sendTestEmail();
        setMsg(r.ok ? { ok: true, text: `Sent to ${r.to}. Check your inbox (and spam).` } : { ok: false, text: r.error });
      })}>
        {pending ? "Sending…" : "Send test email"}
      </Button>
      {msg && <span className={`max-w-xs text-right text-xs ${msg.ok ? "text-success" : "text-danger"}`}>{msg.text}</span>}
    </div>
  );
}
