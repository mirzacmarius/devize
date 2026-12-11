import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { useDoubleCheck } from "@devize/ui/utils";
import { useMutation } from "convex/react";
import { useState } from "react";
import { intentProps, OnceShown, onIntent } from "@/components/on-intent";
import { useScopedI18n } from "@/locales/client";
import {
  ErrorText,
  ExternalLink,
  Panel,
  Pill,
  useFormat,
  useRun,
} from "../../../_components/ui";
import type { Contact, Message } from "./types";

export function ContactsPanel({
  manufacturerId,
  contacts,
  message,
}: {
  manufacturerId: Id<"manufacturers">;
  contacts: Contact[];
  message: Message | undefined;
}) {
  const t = useScopedI18n("admin.manufacturer.contacts");
  const tAdmin = useScopedI18n("admin");
  const chooseContact = useMutation(api.manufacturers.outreach.chooseContact);
  const suppress = useMutation(api.manufacturers.outreach.suppress);
  const removeContact = useMutation(api.manufacturers.admin.removeContact);
  const stillInTouch = useMutation(api.manufacturers.admin.stillInTouch);
  const { run, error, pending } = useRun();
  const format = useFormat();
  const canUse = message?.status === "draft";
  // A firm in touch keeps its people's addresses 2 years after the last
  // message between us; a new answer starts them again.
  const inTouch = contacts.some(
    (contact) => contact.retention?.rule === "inactive",
  );

  return (
    <Panel
      title={t("title")}
      description={t("description")}
      actions={
        inTouch && (
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => run(() => stillInTouch({ manufacturerId }))}
          >
            {t("stillInTouch")}
          </Button>
        )
      }
    >
      <p className="text-body text-ink-3">{t("retention")}</p>
      <ErrorText error={error} />
      {contacts.length === 0 ? (
        <p className="text-body text-ink-3">{t("empty")}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {contacts.map((contact) => (
            <li
              key={contact._id}
              className="flex flex-col gap-2 py-3 first:pt-0"
            >
              <div className="flex flex-wrap items-center gap-2 text-body">
                <span className="font-medium text-ink">
                  {contact.email ?? <ExternalLink href={contact.url ?? ""} />}
                </span>
                <Pill>{tAdmin(`contactKind.${contact.kind}`)}</Pill>
                {contact.origin === "manual" ? (
                  <Pill>{t("manual")}</Pill>
                ) : contact.sourceVerified ? (
                  <Pill tone="success">{t("verified")}</Pill>
                ) : (
                  <Pill tone="warning">{t("unverified")}</Pill>
                )}
                {contact.suppressed && (
                  <Pill tone="danger">{t("suppressed")}</Pill>
                )}
                {message?.to && contact.email === message.to && (
                  <Pill tone="active">{tAdmin("manufacturer.email.to")}</Pill>
                )}
                {contact.retention &&
                  (contact.retention.at === null ? (
                    <Pill>{t("kept")}</Pill>
                  ) : contact.retention.rule === "inactive" ? (
                    <Pill>
                      {t("keptUntil", {
                        date: format.date(contact.retention.at),
                      })}
                    </Pill>
                  ) : (
                    <Pill tone="warning">
                      {contact.retention.at === 0
                        ? t("erasesNow")
                        : t("erasesOn", {
                            date: format.date(contact.retention.at),
                          })}
                    </Pill>
                  ))}
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-meta text-ink-3">
                {contact.role && <span>{contact.role}</span>}
                {contact.sourceUrl && (
                  <ExternalLink href={contact.sourceUrl}>
                    {t("source")}
                  </ExternalLink>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {canUse &&
                  message &&
                  contact.email !== message.to &&
                  !contact.suppressed && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={pending}
                      onClick={() =>
                        run(() =>
                          chooseContact({
                            messageId: message._id,
                            contactId: contact._id,
                          }),
                        )
                      }
                    >
                      {t("use")}
                    </Button>
                  )}
                {contact.email && !contact.suppressed && (
                  <SuppressButton
                    disabled={pending}
                    onConfirm={() =>
                      run(() => suppress({ value: contact.email ?? "" }))
                    }
                  />
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    run(() => removeContact({ contactId: contact._id }))
                  }
                >
                  {t("remove")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <AddContact manufacturerId={manufacturerId} />
    </Panel>
  );
}

// Excluding an address also erases a person's address everywhere, so it
// asks twice.
function SuppressButton({
  disabled,
  onConfirm,
}: {
  disabled: boolean;
  onConfirm: () => void;
}) {
  const t = useScopedI18n("admin.manufacturer.contacts");
  const { doubleCheck, getButtonProps } = useDoubleCheck();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={disabled}
      {...getButtonProps({ onClick: doubleCheck ? onConfirm : undefined })}
    >
      {doubleCheck ? t("suppressConfirm") : t("suppress")}
    </Button>
  );
}

// Behind a closed summary: the form loads once a pointer or the focus
// reaches it (byte budgets, ADR 0063).
const AddContactForm = onIntent(() =>
  import("./add-contact-form").then((module) => module.AddContactForm),
);

function AddContact({
  manufacturerId,
}: {
  manufacturerId: Id<"manufacturers">;
}) {
  const t = useScopedI18n("admin.manufacturer.contacts.add");
  const [open, setOpen] = useState(false);
  return (
    <details
      className="text-body"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary
        className="cursor-pointer font-medium text-ink-2"
        {...intentProps(AddContactForm.preload)}
      >
        {t("title")}
      </summary>
      <OnceShown when={open}>
        <AddContactForm.Component manufacturerId={manufacturerId} />
      </OnceShown>
    </details>
  );
}
