import { api } from "@devize/backend/convex/_generated/api";
import type { Doc, Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@devize/ui/dialog";
import { Icons } from "@devize/ui/icons";
import { Input } from "@devize/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@devize/ui/select";
import { useMutation, useQuery } from "convex/react";
import { type FormEvent, useState } from "react";
import { Field } from "@/components/field";
import { useFirm } from "@/components/firm-provider";
import { useRun } from "@/components/use-run";
import { useScopedI18n } from "@/locales/client";
import { CopyLinkButton, inviteLink } from "./members-settings";

type InvitedRole = Doc<"invitations">["role"];

const invitedRoles: InvitedRole[] = ["member", "admin"];

/**
 * Inviting a colleague by email, then the invitation's link to copy. Loads on
 * intent from the members page (ADR 0063).
 */
export function InviteDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useScopedI18n("settings.members");
  const tc = useScopedI18n("common");
  const { firm } = useFirm();
  const [invited, setInvited] = useState<{
    invitationId: Id<"invitations">;
    email: string;
    token: string;
  } | null>(null);
  // Whether the email went out, once the invitation is made.
  const invitations = useQuery(
    api.accounts.invitations.listForOrganization,
    invited ? { organizationId: firm._id } : "skip",
  );
  const emailStatus = invitations?.find(
    (invitation) => invitation._id === invited?.invitationId,
  )?.emailStatus;
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setInvited(null);
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent closeLabel={tc("close")} className="max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {invited ? t("invitedTitle") : t("inviteTitle")}
          </DialogTitle>
          <DialogDescription>
            {invited
              ? t("invitedDescription", { email: invited.email })
              : t("inviteDescription", { firm: firm.name })}
          </DialogDescription>
        </DialogHeader>
        {invited ? (
          <div className="grid gap-5">
            <Field
              label={t("inviteLink")}
              htmlFor="invite-link"
              hint={emailStatus && t(`inviteEmailHint.${emailStatus}`)}
            >
              <Input
                id="invite-link"
                readOnly
                value={inviteLink(invited.token)}
                onFocus={(event) => event.target.select()}
                className="font-mono text-code"
              />
            </Field>
            <div className="flex justify-end gap-3">
              <Button variant="ghost" onClick={() => close(false)}>
                {t("done")}
              </Button>
              <CopyLinkButton token={invited.token} variant="default" />
            </div>
          </div>
        ) : (
          open && (
            <InviteForm
              onCancel={() => close(false)}
              onInvited={(invitation) => setInvited(invitation)}
            />
          )
        )}
      </DialogContent>
    </Dialog>
  );
}

function InviteForm({
  onCancel,
  onInvited,
}: {
  onCancel: () => void;
  onInvited: (invitation: {
    invitationId: Id<"invitations">;
    email: string;
    token: string;
  }) => void;
}) {
  const t = useScopedI18n("settings.members");
  const tFirm = useScopedI18n("firm");
  const tc = useScopedI18n("common");
  const { firm } = useFirm();
  const run = useRun();
  const create = useMutation(api.accounts.invitations.create);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InvitedRole>("member");
  const [error, setError] = useState<string>();
  const [sending, setSending] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const address = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError(t("inviteEmailInvalid"));
      document.getElementById("invite-email")?.focus();
      return;
    }
    setError(undefined);
    setSending(true);
    const result = await run(() =>
      create({ organizationId: firm._id, email: address, role }),
    );
    setSending(false);
    if (result.ok) {
      onInvited({ ...result.value, email: address });
    }
  };

  return (
    <form className="grid gap-5" onSubmit={submit} noValidate>
      <Field label={t("inviteEmail")} htmlFor="invite-email" error={error}>
        <Input
          id="invite-email"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={t("inviteEmailPlaceholder")}
          autoComplete="off"
          aria-invalid={error !== undefined}
          autoFocus
        />
      </Field>
      <Field
        label={t("inviteRole")}
        htmlFor="invite-role"
        hint={t(`roleHints.${role}`)}
      >
        <Select
          value={role}
          onValueChange={(value) => setRole(value as InvitedRole)}
        >
          <SelectTrigger id="invite-role">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {invitedRoles.map((value) => (
              <SelectItem key={value} value={value}>
                {tFirm(`roles.${value}`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <div className="flex justify-end gap-3">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {tc("cancel")}
        </Button>
        <Button type="submit" disabled={sending}>
          {sending && <Icons.Loader className="animate-spin" aria-hidden />}
          {t("sendInvite")}
        </Button>
      </div>
    </form>
  );
}
