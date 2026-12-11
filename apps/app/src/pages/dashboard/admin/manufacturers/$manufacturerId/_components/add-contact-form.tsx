import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { Button } from "@devize/ui/button";
import { Input } from "@devize/ui/input";
import { useMutation } from "convex/react";
import { useState } from "react";
import { useScopedI18n } from "@/locales/client";
import {
  ErrorText,
  Field,
  NativeSelect,
  useRun,
} from "../../../_components/ui";

const kinds = ["generic", "department", "person", "form"] as const;

/** Adds a contact research missed: an address, a person or a form. */
export function AddContactForm({
  manufacturerId,
}: {
  manufacturerId: Id<"manufacturers">;
}) {
  const t = useScopedI18n("admin.manufacturer.contacts.add");
  const tAdmin = useScopedI18n("admin");
  const addContact = useMutation(api.manufacturers.admin.addContact);
  const [kind, setKind] = useState<(typeof kinds)[number]>("generic");
  const [email, setEmail] = useState("");
  const [url, setUrl] = useState("");
  const [role, setRole] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const { run, error, pending } = useRun();

  return (
    <form
      className="mt-3 grid gap-3 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          await addContact({
            manufacturerId,
            kind,
            email: kind === "form" ? undefined : email,
            url: kind === "form" ? url : undefined,
            role,
            sourceUrl,
          });
          setEmail("");
          setUrl("");
          setRole("");
          setSourceUrl("");
        });
      }}
    >
      <Field label={t("kind")} htmlFor="contact_kind">
        <NativeSelect
          id="contact_kind"
          value={kind}
          onChange={(event) =>
            setKind(event.target.value as (typeof kinds)[number])
          }
        >
          {kinds.map((value) => (
            <option key={value} value={value}>
              {tAdmin(`contactKind.${value}`)}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {kind === "form" ? (
        <Field label={t("url")} htmlFor="contact_url">
          <Input
            id="contact_url"
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            required
          />
        </Field>
      ) : (
        <Field label={t("email")} htmlFor="contact_email">
          <Input
            id="contact_email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </Field>
      )}
      <Field label={t("role")} htmlFor="contact_role">
        <Input
          id="contact_role"
          value={role}
          onChange={(event) => setRole(event.target.value)}
        />
      </Field>
      <Field label={t("source")} htmlFor="contact_source">
        <Input
          id="contact_source"
          type="url"
          value={sourceUrl}
          onChange={(event) => setSourceUrl(event.target.value)}
        />
      </Field>
      <div className="flex items-center gap-3 sm:col-span-2">
        <Button type="submit" size="sm" disabled={pending}>
          {t("submit")}
        </Button>
        <ErrorText error={error} />
      </div>
    </form>
  );
}
