"use client";

import { Clock } from "lucide-react";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui";
import { fillSuggestedEstimates } from "./actions";

export function FillEstimatesButton() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        variant="secondary"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await fillSuggestedEstimates();
            setResult(r.tasks + r.templates === 0 ? "Nothing to fill: everything that matches already has hours." : `Added hours to ${r.templates} template task${r.templates === 1 ? "" : "s"} and ${r.tasks} open task${r.tasks === 1 ? "" : "s"}.`);
          })
        }
      >
        <Clock size={15} /> {pending ? "Filling in…" : "Fill in suggested hours"}
      </Button>
      <span className="text-xs text-muted">{result ?? "Typical times for bookkeeping, VAT201, AFS, CIPC, beneficial ownership and IRP6. Only blank estimates are filled."}</span>
    </div>
  );
}
