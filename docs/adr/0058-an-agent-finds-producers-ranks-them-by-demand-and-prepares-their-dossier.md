# An agent finds Producători, ranks them by demand and prepares their dossier

Outreach to Producători (ADR 0006) waits for a super admin to add each firm and start its research. On 10 December 2026 Marius asked for a module that works on its own: it finds Producători, invites them, keeps in touch, helps them add their norms and shows them Devize. This ADR sets up the agent and its first stage; the later stages build on it.

## The agent

- **Off until a super admin turns it on.** Its settings (`agentSettings`) hold a switch, a monthly budget in US dollars (30 by default), and allowances: discoveries per week (2), research per day (3) and dossiers per day (3). It acts on behalf of the super admin who last saved them.
- **One hourly run** (`producerAgent/loop.ts`, a cron) does nothing when it is off, without `ANTHROPIC_API_KEY`, or once the month's AI spending (every kind it starts, research started by hand included, counted from `aiJobs` in Romanian time) reaches the budget, which it notes once in the journal. Otherwise it starts at most one discovery, and at most two research jobs and two dossiers per run within the day's allowance, so the work spreads over the day.
- **A journal** (`agentEvents`) records what it starts and finds, by firm name only. Each entry can be undone from the journal: a discovery or dossier is cancelled, a firm it found is removed with what it made, and research it started is cancelled along with the first email drafts it wrote. Undoing a found firm is refused once an email to it was approved or sent, or it answered. A firm removed this way is remembered (`agentRejections`, by name and domain) so the agent never brings it back.

## Stage 1: discovery, priority, dossiers

- **Discovery.** Claude, with web search, looks for Producători, importers and distributors of one product category at a time (20 categories that follow the base catalog), taking first the categories never searched, then the oldest. Only firms are kept, never people or email addresses, each with the pages it was seen on; size only with a source; firms we already know, rejected or suppressed are skipped. Found firms enter as Producători of wave 0, status new, with the reason they were found.
- **Priority** (`agentScores`, `lib/score.ts`), 0–100, recomputed after research and every night: firms whose products are in contractors' devize and firms that searched for them without finding norms weigh most, then public data sheets, size, a contact found by research and the stores that sell them; importers and distributors weigh less, firms with published norms or claimed profiles much less, and declined, excluded or suppressed firms are blocked. Each score keeps its parts, so a super admin sees why.
- **Demand without the search text.** When a firm searches the catalog, the words are matched against brand keys of known Producători without published norms (`agentBrands`); only a monthly count and which firms searched are kept (`searchDemand`, `searchDemandFirms`), never the text. A firm's rows go when the firm is deleted, and every row after 12 months; the score uses the last 3 months.
- **The dossier** (`agentDossiers`) is what we bring to a Producător before writing: how many firms use or looked for its products, and a Normă-exemplu Claude writes from one of its public PDF data sheets, read by its address and never stored as a file. It is a draft for the Producător to confirm and is never published: norms still need the Producător's written agreement on record (ADR 0006), and nothing taken from a data sheet enters this repository.

## Email stays a person's decision

Research the agent starts ends as before, in a first email drafted from the fixed template, and a super admin approves and sends each one from their own mailbox. The first email stays a request for data with no offer (Legea 506/2004 art. 12 covers legal persons too), sent to generic company addresses with a „stop” opt-out. Resend's acceptable use policy forbids unsolicited email, so sending on its own, in later waves, will go from the company's mailbox on a verified domain, once Marius sets one up, and only for segments he approves. A presentation of Devize and any paid package come only after a Producător shows interest.

## Later stages

1. The dossier in the first email, a history per firm (messages, stage, contact, next step), replies pasted in and sorted by Claude, follow-ups at 7 and 21 days and then stop.
2. A connected company mailbox: sending per approved segment within daily limits, a working unsubscribe link and `List-Unsubscribe`, and replies read from it.
3. Onboarding (claim, import, a tour of the producer portal, monthly statistics), the presentation, the funnel from found to published norms, subject tests and a weekly report.
4. The Admin pages for all of this, at the address the site and the app now share (ADR 0057).

## The Admin panel

Every Admin page already weighs more than the 150 kB a new page may load (ADR 0056), so the agent has no page of its own: its panel sits at the top of Admin → Producători and loads after the list. A super admin turns the agent on or off there, sees what it spent this month against its budget, and opens its limits, the order it works in (each firm's priority with its reasons), its journal with undo, and a search by category started by hand.

The panel's funnel counts the Producători found, researched, contacted (a first email sent), answered, claimed and with published norms, and how many firms answered each email: the first, by variant, and each follow-up. A firm's answer counts for the last email it got before it answered, so a reply rate per email doesn't count the same answer twice.

Below the funnel, the week in figures compares the last 7 days with the 7 before them: Producători added, researched, emails sent, answers and what the agent's AI work cost. That table is the weekly report; it needs no email of its own while a super admin looks at the panel anyway.

## Demand from the app

The catalog page and the Deviz sheet that adds norms tell the agent about a search once its words stay unchanged for a second and a half and the results show no Producător's norm (`apps/app/src/lib/search-demand.ts`). Each set of words counts once per page, and a failed count changes nothing the person sees. The server keeps only the monthly count described above, never the words.

## After a claim

Once a Producător claims its profile, its own firm sees „Primii pași în Devize” on the profile: say who it is, add a first norm, send it for review, see its norms in the catalog. The card goes when every step is done, and loads after the page, for that firm only.

When the agent prepared a dossier with a sample norm, the first-norm step offers it: the producer's people, and only they, start a draft norm of their own from it (`producerAgent/onboarding.startFromSample`), under a code the producer has free, and check it against the data sheet before sending it for review like any other. Devize staff can't start it for them. The dossier keeps the draft's id, so the offer turns into a link to that draft, and the journal notes `sample_used`. Nothing reaches the catalog without the producer sending it for review and Devize publishing it.

## The presentation

Devize presents itself only to a Producător that showed interest. When Claude sorts a reply as `interested` or `question`, the answer it drafts ends, after Claude's own text, with a link to a page made for that firm (`/prezentare/<token>`, `producerAgent/presentations`); an `interested` firm's answer also carries a claim link for the address the answer goes to, made like the thank-you's (ADR 0018) and checked the same way: it must go to that address, and not to a profile already claimed. Claude is told not to write links itself. The answer still waits for a super admin's approval like every email.

The page needs no account. It shows the firm's name, the counts from its dossier (firms that put its products in their devize, firms that searched for its norms and found none, only from 3), the product of its sample norm and how many resources that has, how taking part works, what the firm gets for free, and the way to claim its profile. Every fact on it is Devize's own count or the firm's public data sheet; the sample norm itself stays unpublished. The link lasts 60 days, is reused while it has two weeks left, and shows nothing once the firm declined or was excluded. Its token keeps out of every Referer, like an Ofertă's.

The page counts visits, once per half hour and not a super admin's own, and the first visit goes in the journal as `presentation_viewed`. The firm's relationship panel in Admin shows the link, the visits and when it expires, and makes one to send by hand.

## Consequences

- With the defaults, the agent spends at most 30 US dollars a month on Claude; a research job costs about one dollar.
- Every new table is deleted with its Producător (`producerAgent/cleanup.ts`, from `deleteManufacturer`); journal entries stay, with the firm's name only.
- `aiJobs` gets an index by kind, and two new kinds: `producer_discovery` and `producer_sample_norm`.
