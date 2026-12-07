// Suggested time estimates (minutes) for recurring compliance work, for a
// typical small-business client. Same rules as the one-off migration
// 20261211090000_default_estimates; used by "Fill in suggested hours".
// Anchors: Xero SA (1–3 h/week bookkeeping), Sage SA (VAT201 prep and
// submission 20–45 min excl. capturing), CA ANZ (≈2 h/client/year provisional tax).

/** [project or template name contains…, task title contains…, minutes]; first match wins. "*" = any project. */
type Rule = [string[], string[], number];

const BO = ["*"];
const BOOK = ["bookkeeping"];
const VAT = ["vat"];
const AFS = ["financial statement", "afs"];
const CIPC = ["cipc"];
const IRP6 = ["irp6", "provisional"];

export const ESTIMATE_RULES: Rule[] = [
  [BO, ["identif", "beneficial"], 30],
  [BO, ["mandate"], 20],
  [BO, ["beneficial interest register"], 20],
  [BO, ["disclosure"], 20],
  [BO, ["share register"], 20],
  [BO, ["beneficial owner"], 30],
  [BOOK, ["bank statement"], 10],
  [BOOK, ["supplier invoice"], 10],
  [BOOK, ["sales invoice"], 10],
  [BOOK, ["request"], 15],
  [BOOK, ["captur"], 180],
  [BOOK, ["reconcil"], 60],
  [BOOK, ["review"], 45],
  [BOOK, ["close"], 45],
  [BOOK, ["management account"], 20],
  [BOOK, ["send"], 20],
  [VAT, ["obtain"], 15],
  [VAT, ["report"], 15],
  [VAT, ["reconcil"], 60],
  [VAT, ["review"], 20],
  [VAT, ["submit"], 20],
  [VAT, ["efiling"], 20],
  [VAT, ["payment"], 15],
  [VAT, ["prepare"], 30],
  [AFS, ["trial balance"], 15],
  [AFS, ["fixed asset"], 30],
  [AFS, ["loan"], 15],
  [AFS, ["stock"], 30],
  [AFS, ["request"], 30],
  [AFS, ["adjust"], 240],
  [AFS, ["draft"], 240],
  [AFS, ["review"], 60],
  [AFS, ["sign"], 30],
  [AFS, ["itr14"], 120],
  [CIPC, ["anniversary"], 10],
  [CIPC, ["turnover"], 10],
  [CIPC, ["confirmation"], 10],
  [CIPC, ["file"], 20],
  [CIPC, ["annual return"], 20],
  [CIPC, ["pay"], 10],
  [CIPC, ["send"], 10],
  [IRP6, ["request"], 15],
  [IRP6, ["obtain"], 15],
  [IRP6, ["management account"], 15],
  [IRP6, ["calculat"], 60],
  [IRP6, ["estimat"], 60],
  [IRP6, ["review"], 20],
  [IRP6, ["submit"], 20],
  [IRP6, ["efiling"], 20],
  [IRP6, ["payment"], 15],
  [IRP6, ["prepare"], 30],
  [IRP6, ["send"], 15],
];

/** The suggested estimate for a task in a project (or template), or null when no rule fits. */
export function suggestEstimate(projectNames: (string | null | undefined)[], title: string): number | null {
  const names = projectNames.filter(Boolean).map((n) => n!.toLowerCase());
  const t = title.toLowerCase();
  for (const [projects, words, minutes] of ESTIMATE_RULES) {
    const projectOk = projects[0] === "*" || names.some((n) => projects.some((p) => (p === "afs" ? n.startsWith(p) : n.includes(p))));
    if (projectOk && words.every((w) => t.includes(w))) return minutes;
  }
  return null;
}
