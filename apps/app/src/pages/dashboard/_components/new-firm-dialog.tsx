import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@devize/ui/dialog";
import { FirmForm } from "@/components/firm-form";
import { useScopedI18n } from "@/locales/client";

/** "Firmă nouă" from the firm switcher, loaded when it's about to be chosen. */
export function NewFirmDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const t = useScopedI18n("firm");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("close")} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("newFirm")}</DialogTitle>
          <DialogDescription>{t("newFirmDescription")}</DialogDescription>
        </DialogHeader>
        <FirmForm onCreated={onCreated} />
      </DialogContent>
    </Dialog>
  );
}
