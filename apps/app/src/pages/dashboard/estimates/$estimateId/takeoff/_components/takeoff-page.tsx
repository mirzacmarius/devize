import { api } from "@devize/backend/convex/_generated/api";
import type { Id } from "@devize/backend/convex/_generated/dataModel";
import {
  Breadcrumb,
  BreadcrumbLink,
  BreadcrumbSeparator,
} from "@devize/ui/breadcrumb";
import { PageHeader } from "@devize/ui/page-header";
import { useQuery } from "convex/react";
import { Suspense, useState } from "react";
import { Link } from "@/components/link";
import { OnceShown, onIntent, useIdlePreload } from "@/components/on-intent";
import { useRouteParam } from "@/components/use-route-param";
import { estimateCode } from "@/lib/format";
import { useScopedI18n } from "@/locales/client";
import { RoomsCard } from "./rooms-card";
import { SummaryCard } from "./summary-card";
import type { Room, Target } from "./types";

// The dialogs load once the page is idle, or when one opens first (byte
// budgets, ADR 0063).
const RoomDialog = onIntent(() =>
  import("./room-dialog").then((module) => module.RoomDialog),
);
const TakeoffDialog = onIntent(() =>
  import("./takeoff-dialog").then((module) => module.TakeoffDialog),
);
const RoomsTakeoffDialog = onIntent(() =>
  import("./rooms-takeoff-dialog").then((module) => module.RoomsTakeoffDialog),
);
// The Articole under the Camere, and the appendix's buttons, which wait for
// the Deviz the documents read, load after the page shows too.
const ItemsCard = onIntent(() =>
  import("./items-card").then((module) => module.ItemsCard),
);
const AppendixButtons = onIntent(() =>
  import("./appendix-buttons").then((module) => module.AppendixButtons),
);

type Panel =
  | { kind: "room"; room: Room | "new" }
  | { kind: "rows"; target: Target }
  | { kind: "fromRooms"; target: Target };

/**
 * The Antemăsurătoare of a Deviz: its Camere with their dimensions and
 * openings, and its Articole with the rows behind their quantities, typed
 * by hand or written from the rooms. The appendix downloads from here.
 */
export function TakeoffPage() {
  const estimateId = useRouteParam("estimateId") as Id<"estimates">;
  useIdlePreload(
    RoomDialog.preload,
    TakeoffDialog.preload,
    RoomsTakeoffDialog.preload,
  );
  const t = useScopedI18n("takeoff");
  const tEstimate = useScopedI18n("estimate");
  const tc = useScopedI18n("common");
  const data = useQuery(api.takeoffs.page.forEstimate, { estimateId });
  // The Deviz as the documents read it, for the appendix.
  const estimate = useQuery(api.estimates.estimates.get, { estimateId });
  const [panel, setPanel] = useState<Panel | null>(null);
  const close = () => setPanel(null);

  if (data === undefined) {
    return <p className="m-0 text-body text-ink-3">{tc("loading")}</p>;
  }

  const code = estimateCode(data.estimate.number, data.estimate.revision);
  const locked = data.estimate.locked;
  const measured =
    data.rooms.length > 0 ||
    data.items.some((item) => item.takeoffs.length > 0);

  return (
    <>
      <PageHeader
        breadcrumb={
          <Breadcrumb aria-label={tEstimate("breadcrumb")}>
            <BreadcrumbLink asChild>
              <Link href="/estimates">{tEstimate("breadcrumbList")}</Link>
            </BreadcrumbLink>
            <BreadcrumbSeparator />
            <BreadcrumbLink asChild className="min-w-0">
              <Link href={`/estimates/${estimateId}`}>
                <span className="truncate">
                  {code} · {data.estimate.title}
                </span>
              </Link>
            </BreadcrumbLink>
          </Breadcrumb>
        }
        title={t("title")}
        actions={
          estimate &&
          measured && (
            <Suspense fallback={null}>
              <AppendixButtons.Component estimate={estimate} />
            </Suspense>
          )
        }
      />
      <div className="grid min-w-0 gap-6">
        <SummaryCard data={data} />
        <RoomsCard
          estimateId={estimateId}
          rooms={data.rooms}
          locked={locked}
          onAdd={() => setPanel({ kind: "room", room: "new" })}
          onEdit={(room) => setPanel({ kind: "room", room })}
        />
        <Suspense fallback={null}>
          <ItemsCard.Component
            sections={data.sections}
            items={data.items}
            orphans={data.orphans}
            rooms={data.rooms}
            locked={locked}
            onRows={(target) => setPanel({ kind: "rows", target })}
            onFromRooms={(target) => setPanel({ kind: "fromRooms", target })}
          />
        </Suspense>
      </div>
      <OnceShown when={panel?.kind === "room"}>
        <RoomDialog.Component
          estimateId={estimateId}
          room={panel?.kind === "room" ? panel.room : null}
          onClose={close}
        />
      </OnceShown>
      <OnceShown when={panel?.kind === "rows"}>
        <TakeoffDialog.Component
          target={panel?.kind === "rows" ? panel.target : null}
          onClose={close}
        />
      </OnceShown>
      <OnceShown when={panel?.kind === "fromRooms"}>
        <RoomsTakeoffDialog.Component
          target={panel?.kind === "fromRooms" ? panel.target : null}
          rooms={data.rooms}
          onClose={close}
        />
      </OnceShown>
    </>
  );
}
