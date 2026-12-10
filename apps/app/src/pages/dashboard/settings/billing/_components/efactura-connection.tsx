import { api } from "@devize/backend/convex/_generated/api";
import { Button } from "@devize/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@devize/ui/card";
import { toast } from "@devize/ui/sonner";
import { StatusPill, type StatusPillProps } from "@devize/ui/status-pill";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { Fact, FactList } from "@/components/fact-list";
import { useFirm } from "@/components/firm-provider";
import { SegmentedControl } from "@/components/segmented-control";
import { useRun } from "@/components/use-run";
import { WarningNote } from "@/components/warning-note";
import { formatDay } from "@/lib/format";
import { usePathname, useRouter, useSearchParams } from "@/lib/navigation";
import { useCurrentLocale, useScopedI18n } from "@/locales/client";

type Spv = FunctionReturnType<typeof api.efactura.connection.get>;
type Environment = Spv["available"][number];
type Connection = NonNullable<Spv["connection"]>;

const statusTones: Record<Connection["status"], StatusPillProps["tone"]> = {
  active: "success",
  expired: "danger",
  no_access: "warning",
};

/**
 * Back from ANAF's sign-in, the page holds ANAF's code as `anaf_code`: it is
 * traded for the firm's tokens once, as the member who started, and the
 * address loses it at once, so a reload can't use it again.
 */
function useReturnFromAnaf() {
  const ts = useScopedI18n("spv.settings");
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const finish = useAction(api.efactura.connection.finish);
  const state = params.get("anaf_state");
  const code = params.get("anaf_code");
  const error = params.get("anaf_error");
  const done = useRef(false);

  useEffect(() => {
    if (done.current || (!error && !(state && code))) {
      return;
    }
    done.current = true;
    router.replace(pathname, { scroll: false });
    if (error || !state || !code) {
      toast.error(
        error === "stale" ? ts("returned.stale") : ts("returned.denied"),
      );
      return;
    }
    void finish({ state, code }).then(
      (result) => {
        if (result.outcome === "connected") {
          toast.success(ts("returned.connected"));
        } else if (result.outcome === "refused") {
          toast.error(
            result.message
              ? ts("returned.refused", { message: result.message })
              : ts("returned.refusedPlain"),
          );
        } else {
          toast.error(ts(`returned.${result.outcome}`));
        }
      },
      () => toast.error(ts("returned.unavailable")),
    );
  }, [code, error, finish, pathname, router, state, ts]);
}

/**
 * Where the firm stands with e-Factura: connect it to SPV with a qualified
 * certificate (owners and admins), and see whether the connection still
 * works. Without an ANAF application on the deployment, the XML way.
 */
export function EfacturaConnectionCard() {
  const t = useScopedI18n("settings.billing");
  const ts = useScopedI18n("spv.settings");
  const { firm } = useFirm();
  const spv = useQuery(api.efactura.connection.get, {
    organizationId: firm._id,
  });
  useReturnFromAnaf();

  return (
    <Card>
      <CardHeader className="grid justify-stretch gap-1">
        <div className="flex items-baseline justify-between gap-3">
          <CardTitle>{t("efacturaTitle")}</CardTitle>
          {spv?.connection && (
            <StatusPill tone={statusTones[spv.connection.status]}>
              {ts(`status.${spv.connection.status}`)}
            </StatusPill>
          )}
        </div>
        <CardDescription>{t("efacturaDescription")}</CardDescription>
      </CardHeader>
      <CardContent>
        {spv === undefined ? null : spv.connection ? (
          <Connected spv={spv} connection={spv.connection} />
        ) : spv.available.length > 0 ? (
          <Connect spv={spv} />
        ) : (
          <>
            <p className="m-0 text-body text-ink-2">{t("efacturaManual")}</p>
            <p className="m-0 text-meta text-ink-3">{t("efacturaNext")}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** Starts ANAF's sign-in: the browser leaves for ANAF, and comes back here. */
function useStart() {
  const { firm } = useFirm();
  const run = useRun();
  const start = useMutation(api.efactura.connection.start);
  const [busy, setBusy] = useState(false);
  return {
    busy,
    start: async (environment: Environment) => {
      setBusy(true);
      const result = await run(() =>
        start({
          organizationId: firm._id,
          environment,
          origin: window.location.origin,
        }),
      );
      if (result.ok) {
        window.location.assign(result.value);
      } else {
        setBusy(false);
      }
    },
  };
}

function Connect({ spv }: { spv: Spv }) {
  const t = useScopedI18n("settings.billing");
  const ts = useScopedI18n("spv.settings");
  const [environment, setEnvironment] = useState<Environment>(
    spv.available[0] ?? "prod",
  );
  const { busy, start } = useStart();
  return (
    <>
      <p className="m-0 text-body text-ink-2">
        {ts("intro", { cui: spv.cui ?? "–" })}
      </p>
      {(spv.available.length > 1 || environment !== "prod") && (
        <div className="grid gap-1.5">
          {spv.available.length > 1 && (
            <SegmentedControl
              label={ts("environment")}
              className="w-fit"
              value={environment}
              onChange={setEnvironment}
              options={spv.available.map((value) => ({
                value,
                label: ts(`environments.${value}`),
              }))}
            />
          )}
          <p className="m-0 text-meta text-ink-3">
            {ts(`environmentHints.${environment}`)}
          </p>
        </div>
      )}
      {!spv.cui && <WarningNote>{ts("noCui")}</WarningNote>}
      {spv.canManage ? (
        <div>
          <Button
            type="button"
            disabled={busy || !spv.cui}
            onClick={() => start(environment)}
          >
            {ts("connect")}
          </Button>
        </div>
      ) : (
        <p className="m-0 text-meta text-ink-3">{ts("adminsOnly")}</p>
      )}
      <p className="m-0 text-meta text-ink-3">{t("efacturaManual")}</p>
    </>
  );
}

function Connected({ spv, connection }: { spv: Spv; connection: Connection }) {
  const ts = useScopedI18n("spv.settings");
  const locale = useCurrentLocale();
  const { firm } = useFirm();
  const run = useRun();
  const { busy, start } = useStart();
  const recheck = useMutation(api.efactura.connection.recheck);
  const disconnect = useMutation(api.efactura.connection.disconnect);
  const syncNow = useMutation(api.efactura.sync.syncNow);
  const [confirming, setConfirming] = useState(false);
  const [working, setWorking] = useState(false);
  const day = (timestamp: number | null) =>
    timestamp === null ? ts("never") : formatDay(timestamp, locale);
  const act = async (action: () => Promise<unknown>, success: string) => {
    setWorking(true);
    await run(action, success);
    setWorking(false);
  };

  const note =
    connection.status === "expired"
      ? connection.problem === "key"
        ? ts("keyNote")
        : ts("expiredNote")
      : connection.status === "no_access"
        ? ts("noAccessNote", { cui: spv.cui ?? "–" })
        : null;
  const anafSaid =
    connection.problem && connection.problem !== "key"
      ? ts("anafSaid", { message: connection.problem })
      : null;

  return (
    <>
      {connection.environment !== "prod" && (
        <p className="m-0 text-meta text-ink-3">
          {ts(`environmentHints.${connection.environment}`)}
        </p>
      )}
      {note && (
        <div className="grid gap-1">
          <WarningNote role="alert">{note}</WarningNote>
          {anafSaid && (
            <p className="m-0 pl-5 text-meta text-ink-3 [overflow-wrap:anywhere]">
              {anafSaid}
            </p>
          )}
        </div>
      )}
      <FactList>
        {connection.environment !== "prod" && (
          <Fact label={ts("environment")}>
            {ts(`environments.${connection.environment}`)}
          </Fact>
        )}
        <Fact label={ts("connectedBy")}>
          {ts("connectedOn", {
            name: connection.connectedBy ?? ts("someone"),
            date: formatDay(connection.connectedAt, locale),
          })}
        </Fact>
        <Fact label={ts("validUntil")}>
          {formatDay(connection.refreshExpiresAt, locale)}
        </Fact>
        <Fact label={ts("checked")}>{day(connection.checkedAt)}</Fact>
        <Fact label={ts("synced")}>{day(connection.syncedAt)}</Fact>
      </FactList>
      <p className="m-0 text-meta text-ink-3">{ts("renewHint")}</p>
      <div className="flex flex-wrap gap-2">
        {connection.status === "active" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={working}
            title={ts("syncHint")}
            onClick={() =>
              act(
                () => syncNow({ organizationId: firm._id }),
                ts("syncStarted"),
              )
            }
          >
            {ts("sync")}
          </Button>
        )}
        {spv.canManage && connection.status !== "expired" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={working}
            onClick={() =>
              act(() => recheck({ organizationId: firm._id }), ts("rechecking"))
            }
          >
            {ts("recheck")}
          </Button>
        )}
        {spv.canManage && (
          <>
            <Button
              type="button"
              variant={connection.status === "active" ? "outline" : "default"}
              size="sm"
              disabled={busy || !spv.cui}
              onClick={() => start(connection.environment)}
            >
              {ts("reconnect")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={working}
              onClick={() => setConfirming(true)}
            >
              {ts("disconnect")}
            </Button>
          </>
        )}
      </div>
      {connection.status === "active" && (
        <p className="m-0 text-meta text-ink-3">{ts("syncHint")}</p>
      )}
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title={ts("disconnectTitle")}
        description={ts("disconnectDescription")}
        confirm={ts("disconnect")}
        destructive
        busy={working}
        onConfirm={async () => {
          await act(
            () => disconnect({ organizationId: firm._id }),
            ts("disconnected"),
          );
          setConfirming(false);
        }}
      />
    </>
  );
}
