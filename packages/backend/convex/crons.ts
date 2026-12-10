import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Reads the pages of store products firms chose again, a few at a time
// (docs/adr/0010).
crons.interval(
  "refresh chosen store products",
  { minutes: 5 },
  internal.prices.refresh.refreshDue,
  {},
);

// Deletes the uploads nobody claimed every hour, and every day what signing
// in left behind that is of no more use (docs/adr/0045).
crons.interval(
  "delete uploads nobody claimed",
  { hours: 1 },
  internal.accounts.uploads.sweep,
  {},
);
crons.cron(
  "delete what signing in left behind",
  "45 3 * * *",
  internal.signInLeftovers.sweep,
  {},
);

// Checks sent and accepted devize against today's prices, before the
// working day starts in Romania (04:00 UTC).
crons.cron(
  "check sent devize for price alerts",
  "0 4 * * *",
  internal.prices.alerts.sweep,
  {},
);

// Reads BNR's reference rates, published around 13:00 in Romania on banking
// days; the second run catches a late publication. Weekends read Friday's
// rate again, which is kept once (docs/adr/0042).
crons.cron(
  "read BNR exchange rates",
  "15 11,14 * * *",
  internal.exchange.rates.refresh,
  {},
);

// Erases the addresses of people at producers once the privacy page says
// they go, and research reports older than 25 days (docs/adr/0043).
crons.cron(
  "erase producer contacts past their time",
  "15 3 * * *",
  internal.manufacturers.retention.sweep,
  {},
);

// The Agentul de producători: every Producător's priority before the working
// day, then each hour, while a super admin has it on, a discovery, research
// and dossiers within its allowances and budget (docs/adr/0058).
crons.cron(
  "rank producers for the agent",
  "40 3 * * *",
  internal.producerAgent.priority.sweep,
  {},
);
crons.cron(
  "run the producer agent",
  "20 * * * *",
  internal.producerAgent.loop.tick,
  {},
);

// Deletes claim links a month after they expire (docs/adr/0047).
crons.cron(
  "delete expired claim links",
  "30 3 * * *",
  internal.producers.claimLinks.deleteExpired,
  {},
);

// Sends invoices to ANAF and asks after them on their own schedule; this
// starts again, every 10 minutes, the steps that should have run and didn't.
// Every night, renews the SPV tokens that run out within 10 days
// (docs/adr/0057).
crons.interval(
  "resume e-Factura sendings",
  { minutes: 10 },
  internal.efactura.send.sweep,
  {},
);
crons.cron(
  "renew SPV tokens",
  "20 2 * * *",
  internal.efactura.connection.refreshDue,
  {},
);
crons.cron(
  "forget what the ANAF simulator was sent",
  "25 2 * * *",
  internal.efactura.simulator.forget,
  {},
);

export default crons;
