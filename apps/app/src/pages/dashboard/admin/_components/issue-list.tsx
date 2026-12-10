import { useScopedI18n } from "@/locales/client";
import { Pill, type Tone } from "./ui";

const levelTone: Record<string, Tone> = {
  error: "danger",
  warning: "warning",
  info: "neutral",
};

const issueCodes = [
  "empty_subject",
  "placeholder",
  "missing_optout",
  "missing_signature",
  "banned_phrase",
  "word_limit",
  "cedilla",
  "missing_recipient",
  "invalid_recipient",
  "suppressed_recipient",
  "unverified_recipient",
  "recipient_other_domain",
  "claim_link_mismatch",
  "already_claimed",
  "missing_controller",
  "recipient_erased",
  "ai_written",
  "no_resources",
  "quantity_invalid",
  "unit_unknown",
  "labor_sum",
  "no_labor",
];

/** Explains a problem found in a draft or an extracted norm. */
export function useIssueText() {
  // Some messages take the issue's detail and some don't; all get it.
  const t = useScopedI18n("admin.issues") as unknown as (
    key: string,
    params: { detail: string },
  ) => string;
  return (issue: { code: string; detail?: string }) =>
    issueCodes.includes(issue.code)
      ? t(issue.code, { detail: issue.detail ?? "" })
      : [issue.code, issue.detail].filter(Boolean).join(": ");
}

export function IssueList({
  issues,
}: {
  issues: { code: string; level: string; detail?: string }[];
}) {
  const issueText = useIssueText();
  const t = useScopedI18n("admin.level");
  return (
    <ul className="flex flex-col gap-1.5">
      {issues.map((issue) => (
        <li
          key={`${issue.code}-${issue.detail ?? ""}`}
          className="flex items-start gap-2 text-body text-ink-2"
        >
          <Pill tone={levelTone[issue.level] ?? "neutral"}>
            {issue.level === "error" || issue.level === "warning"
              ? t(issue.level)
              : t("info")}
          </Pill>
          <span>{issueText(issue)}</span>
        </li>
      ))}
    </ul>
  );
}
