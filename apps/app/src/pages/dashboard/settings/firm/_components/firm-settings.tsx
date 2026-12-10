import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import { TERMS_VERSION } from "@devize/backend/convex/accounts/terms";
import { Button } from "@devize/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@devize/ui/card";
import { Icons } from "@devize/ui/icons";
import { Input } from "@devize/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@devize/ui/select";
import { toast } from "@devize/ui/sonner";
import { Switch } from "@devize/ui/switch";
import { cn } from "@devize/ui/utils";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Upload } from "lucide-react";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { Field } from "@/components/field";
import { useFirm } from "@/components/firm-provider";
import { LegalLink } from "@/components/legal-link";
import { useRun } from "@/components/use-run";
import { counties } from "@/lib/counties";
import { formatCalendarDate, formatDay } from "@/lib/format";
import { initials } from "@/lib/initials";
import { cleanCui, isValidCui } from "@/lib/validation";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";

type FirmDetails = FunctionReturnType<typeof api.accounts.organizations.get>;

// What the backend takes as a logo (see accounts/organizations.ts setLogo).
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_LOGO_BYTES = 5 * 1024 * 1024;

// A settings card's footer: a hint on the left, the card's action on the right.
const footer = "justify-between gap-4 border-t bg-card py-3 sm:mt-5";

/**
 * The Firmă's logo and the details its devize, offers and official forms
 * print, and the terms it accepted. Members see them; owners and admins
 * change them.
 */
export function FirmSettings() {
  const { firm } = useFirm();
  const details = useQuery(api.accounts.organizations.get, {
    organizationId: firm._id,
  });
  if (!details) {
    return null;
  }
  const canEdit = details.role === "owner" || details.role === "admin";
  return (
    <>
      <LogoCard firm={details} canEdit={canEdit} />
      {/* A new form for another firm. */}
      <DetailsForm key={details._id} firm={details} canEdit={canEdit} />
      <TermsCard terms={details.terms} />
    </>
  );
}

/** Which version of the terms the firm accepted, who accepted it and when. */
function TermsCard({ terms }: { terms: FirmDetails["terms"] }) {
  const t = useScopedI18n("settings.firm");
  const locale = useCurrentLocale();
  const version = (value: string) => formatCalendarDate(value, locale, "long");
  return (
    <Card>
      <CardHeader className="grid justify-stretch gap-1">
        <CardTitle>{t("termsTitle")}</CardTitle>
        <CardDescription>{t("termsDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-2 text-meta text-ink-3">
        {/* The documents, ahead of who accepted them. */}
        <p className="m-0 flex flex-wrap gap-x-5 gap-y-1 text-body text-ink">
          <LegalLink document="terms" />
          <LegalLink document="dpa" />
        </p>
        {terms ? (
          <p className="m-0">
            {terms.acceptedBy
              ? t("termsAccepted", {
                  version: version(terms.version),
                  name: terms.acceptedBy,
                  date: formatDay(terms.acceptedAt, locale),
                })
              : t("termsAcceptedFormer", {
                  version: version(terms.version),
                  date: formatDay(terms.acceptedAt, locale),
                })}
          </p>
        ) : (
          <p className="m-0">{t("termsNone")}</p>
        )}
        {terms && terms.version !== TERMS_VERSION && (
          <p className="m-0">
            {t("termsNewer", { version: version(TERMS_VERSION) })}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function LogoCard({ firm, canEdit }: { firm: FirmDetails; canEdit: boolean }) {
  const t = useScopedI18n("settings.firm");
  const generateUploadUrl = useMutation(api.accounts.files.generateUploadUrl);
  const setLogo = useMutation(api.accounts.organizations.setLogo);
  const run = useRun();
  const [busy, setBusy] = useState(false);
  const inputId = "firm-logo-file";

  const upload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) {
      return;
    }
    if (!LOGO_TYPES.includes(file.type) || file.size > MAX_LOGO_BYTES) {
      toast.error(t("logoTooBig"));
      return;
    }
    setBusy(true);
    await run(async () => {
      const response = await fetch(
        await generateUploadUrl({ organizationId: firm._id }),
        { method: "POST", headers: { "Content-Type": file.type }, body: file },
      );
      if (!response.ok) {
        throw new Error(`Upload failed with status ${response.status}`);
      }
      const { storageId } = (await response.json()) as {
        storageId: Id<"_storage">;
      };
      await setLogo({ organizationId: firm._id, storageId });
    }, t("logoSaved"));
    setBusy(false);
  };

  return (
    <Card>
      <CardHeader className="grid justify-stretch gap-1">
        <CardTitle>{t("logoTitle")}</CardTitle>
        <CardDescription>
          {t("logoDescription")}
          {canEdit && ` ${t("logoHint")}`}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-4">
        <div className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-md border border-border bg-card">
          {firm.logoUrl ? (
            <img
              src={firm.logoUrl}
              alt={t("logoAlt", { firm: firm.name })}
              className="size-full object-contain p-1"
            />
          ) : (
            <span
              aria-hidden
              className="text-body font-semibold tracking-[0.02em] text-ink-3"
            >
              {initials(firm.name)}
            </span>
          )}
        </div>
        {canEdit && (
          <div className="flex shrink-0 gap-2">
            {firm.logoUrl && (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  run(
                    () =>
                      setLogo({ organizationId: firm._id, storageId: null }),
                    t("logoRemoved"),
                  )
                }
              >
                {t("removeLogo")}
              </Button>
            )}
            {/* As tall as the form's fields. */}
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => document.getElementById(inputId)?.click()}
            >
              {/* With its mark, as every outlined button that does something. */}
              {busy ? (
                <Icons.Loader className="animate-spin" aria-hidden />
              ) : (
                <Upload aria-hidden />
              )}
              {firm.logoUrl ? t("changeLogo") : t("uploadLogo")}
            </Button>
            <input
              id={inputId}
              type="file"
              accept={LOGO_TYPES.join(",")}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={upload}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function DetailsForm({
  firm,
  canEdit,
}: {
  firm: FirmDetails;
  canEdit: boolean;
}) {
  const t = useScopedI18n("settings.firm");
  const tFirm = useScopedI18n("firm");
  const tc = useScopedI18n("common");
  const update = useMutation(api.accounts.organizations.update);
  const run = useRun();
  const [name, setName] = useState(firm.name);
  const [cui, setCui] = useState(firm.cui ?? "");
  const [tradeRegister, setTradeRegister] = useState(firm.tradeRegister ?? "");
  const [address, setAddress] = useState(firm.address ?? "");
  const [county, setCounty] = useState(firm.county ?? "");
  const [email, setEmail] = useState(firm.email ?? "");
  const [phone, setPhone] = useState(firm.phone ?? "");
  const [vatPayer, setVatPayer] = useState(firm.vatPayer);
  const [errors, setErrors] = useState<{
    name?: string;
    cui?: string;
    email?: string;
  }>({});
  const [saving, setSaving] = useState(false);
  const changed =
    name !== firm.name ||
    cui !== (firm.cui ?? "") ||
    tradeRegister !== (firm.tradeRegister ?? "") ||
    address !== (firm.address ?? "") ||
    county !== (firm.county ?? "") ||
    email !== (firm.email ?? "") ||
    phone !== (firm.phone ?? "") ||
    vatPayer !== firm.vatPayer;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const found = {
      name: name.trim() ? undefined : tFirm("nameRequired"),
      cui: cui.trim() && !isValidCui(cui) ? tFirm("cuiInvalid") : undefined,
      email:
        email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
          ? t("emailInvalid")
          : undefined,
    };
    setErrors(found);
    const fix = found.name
      ? "firm-name"
      : found.cui
        ? "firm-cui"
        : found.email && "firm-email";
    if (fix) {
      document.getElementById(fix)?.focus();
      return;
    }
    setSaving(true);
    // An empty field clears what was saved.
    const saved = {
      name: name.trim(),
      cui: cui.trim() && cleanCui(cui),
      tradeRegister: tradeRegister.trim(),
      address: address.trim(),
      email: email.trim(),
      phone: phone.trim(),
    };
    const result = await run(
      () => update({ organizationId: firm._id, ...saved, county, vatPayer }),
      t("saved"),
    );
    setSaving(false);
    if (result.ok) {
      // The fields show what the firm keeps, such as the CUI without "RO",
      // so nothing is left looking unsaved.
      setName(saved.name);
      setCui(saved.cui);
      setTradeRegister(saved.tradeRegister);
      setAddress(saved.address);
      setEmail(saved.email);
      setPhone(saved.phone);
    }
  };

  return (
    <Card>
      <form onSubmit={submit} noValidate>
        <CardHeader className="grid justify-stretch gap-1">
          <CardTitle>{t("detailsTitle")}</CardTitle>
          <CardDescription>{t("detailsDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <fieldset disabled={!canEdit} className="m-0 grid gap-5 border-0 p-0">
            <Field
              label={tFirm("name")}
              htmlFor="firm-name"
              error={errors.name}
            >
              <Input
                id="firm-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={tFirm("namePlaceholder")}
                autoComplete="organization"
                maxLength={200}
                aria-invalid={errors.name !== undefined}
              />
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={tFirm("cui")} htmlFor="firm-cui" error={errors.cui}>
                <Input
                  id="firm-cui"
                  value={cui}
                  onChange={(event) => setCui(event.target.value)}
                  placeholder={tFirm("cuiPlaceholder")}
                  inputMode="numeric"
                  aria-invalid={errors.cui !== undefined}
                />
              </Field>
              <Field label={t("tradeRegister")} htmlFor="firm-trade-register">
                <Input
                  id="firm-trade-register"
                  value={tradeRegister}
                  onChange={(event) => setTradeRegister(event.target.value)}
                  placeholder={t("tradeRegisterPlaceholder")}
                  maxLength={50}
                />
              </Field>
            </div>
            {/* The county after the address, on one line, as a postal line
                reads, on the halves the rows above stand on. */}
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t("address")} htmlFor="firm-address">
                <Input
                  id="firm-address"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  placeholder={t("addressPlaceholder")}
                  autoComplete="street-address"
                  maxLength={500}
                />
              </Field>
              <Field label={tFirm("county")} htmlFor="firm-county">
                <Select value={county} onValueChange={setCounty}>
                  <SelectTrigger id="firm-county">
                    <SelectValue placeholder={tFirm("countyPlaceholder")} />
                  </SelectTrigger>
                  <SelectContent>
                    {counties.map((value) => (
                      <SelectItem key={value} value={value}>
                        {value}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label={t("phone")} htmlFor="firm-phone">
                <Input
                  id="firm-phone"
                  type="tel"
                  value={phone}
                  onChange={(event) => setPhone(event.target.value)}
                  placeholder={t("phonePlaceholder")}
                  autoComplete="tel"
                  maxLength={50}
                />
              </Field>
              <Field
                label={t("email")}
                htmlFor="firm-email"
                error={errors.email}
              >
                <Input
                  id="firm-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder={t("emailPlaceholder")}
                  autoComplete="email"
                  maxLength={200}
                  aria-invalid={errors.email !== undefined}
                />
              </Field>
            </div>
            <div className="flex items-start gap-3 pt-1">
              <Switch
                id="firm-vat"
                checked={vatPayer}
                onCheckedChange={setVatPayer}
              />
              <div className="grid gap-0.5">
                <label htmlFor="firm-vat" className="text-body text-ink">
                  {tFirm("vatPayer")}
                </label>
                <p className="m-0 text-meta text-ink-3">
                  {tFirm("vatPayerHint")}
                </p>
              </div>
            </div>
          </fieldset>
          {/* Its place stays while there's something to save, so the page
              doesn't move under the one typing. */}
          {canEdit && (
            <span
              aria-hidden
              className={cn(
                "flex items-center justify-end gap-1 text-meta text-ink-3",
                (changed || saving) && "invisible",
              )}
            >
              <Icons.Check className="size-3.5" />
              {t("allSaved")}
            </span>
          )}
        </CardContent>
        {canEdit && (
          <span className="sr-only" aria-live="polite">
            {changed || saving ? t("unsaved") : t("allSaved")}
          </span>
        )}
        {/* Only unsaved changes need a line, and it stays in sight. */}
        {canEdit ? (
          (changed || saving) && (
            <CardFooter
              className={cn(footer, "sticky bottom-0 z-10 lg:bottom-2")}
            >
              <span aria-hidden className="text-meta text-ink-3">
                {t("unsaved")}
              </span>
              <Button type="submit" disabled={saving}>
                {saving && (
                  <Icons.Loader className="animate-spin" aria-hidden />
                )}
                {tc("save")}
              </Button>
            </CardFooter>
          )
        ) : (
          <CardFooter className={footer}>
            <p className="m-0 text-meta text-ink-3">{t("readOnly")}</p>
          </CardFooter>
        )}
      </form>
    </Card>
  );
}
