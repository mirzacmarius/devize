# Firms send their invoices to ANAF's SPV from Devize

Devize wrote each invoice's e-Factura XML and kept its deadline (ADR 0037), but the firm still downloaded the XML and uploaded it in SPV by hand. On 10 December 2026 Marius asked for the sending itself: a firm connects to SPV once, then sends from the invoice page or the list, and Devize follows ANAF's answer and keeps it. This ADR records how; the code is in `packages/backend/convex/efactura/`.

## One connection per firm, made with a qualified certificate

- **Devize has one ANAF application** (`ANAF_CLIENT_ID`, `ANAF_CLIENT_SECRET` on the Convex deployment), registered by Marius in SPV under "Editare profil Oauth" with the e-Factura service. Its callback is on the Convex deployment, `https://<deployment>.convex.site/efactura/callback`, so it stays the same whatever address the app has (Vercel, workers.dev, a domain later).
- **An owner or admin connects the firm** in Setări → Facturare. ANAF's sign-in (`logincert.anaf.ro`) asks for the qualified certificate on their token; the person must have SPV rights for the firm's CUI. Devize never sees the certificate, only the OAuth tokens ANAF gives for it.
- **The code reaches the page, not the callback.** The callback only sends the person on to the billing settings they started from (an origin of `SITE_URL` or `AUTH_REDIRECT_ORIGINS`), with ANAF's code as `anaf_code`, since Convex Auth takes any `?code=` on any page as a sign-in code. The page trades it with `finish`, signed in. The `state` is bound to the member who started, used once, within 15 minutes, so a link to ANAF's sign-in sent to someone else's certificate holder connects nothing.
- **Tokens are sealed** with AES-GCM under a key derived (HKDF) from `ANAF_CLIENT_SECRET`: changing the secret makes every connection ask to be made again. The access token (90 days) is renewed every night in its last 10 days and before use within an hour of running out; the refresh token lasts a year, after which ANAF wants the certificate again. A refusal marks the connection expired; a connection whose certificate has no rights on the CUI is marked so, with ANAF's words, and can be checked again.
- **It is the firm's, through the person who made it.** When that person leaves the firm or is removed, Devize forgets the connection, as their certificate no longer speaks for the firm in Devize. Deleting the firm deletes its connection, its sendings and ANAF's files.

## Sending and following

- **"Trimite la ANAF"** on an issued invoice, or on the list for up to 25 invoices still to send (oldest deadline first, 3 seconds apart), queues a sending (`efacturaUploads`). Each step runs on its own schedule: upload (`/upload?standard=UBL&cif=`), status (`/stareMesaj`) at 1, 1, 2, 3, 5, 10, 20, 30 minutes and on to every 6 hours, for at most 7 days, then download of ANAF's .zip (`/descarcare`). "Verifică acum" asks at once.
- **Every step has a lease** (`nextRunAt`) and is claimed before it runs, so a step that ran late or twice changes nothing; every 10 minutes a sweep starts again the steps that should have run and didn't.
- **Failures are told apart.** ANAF unreachable or a 5xx: the upload is tried again after 1, 5, 15, 60 and 180 minutes, then marked failed. The daily limit: waits 6 hours. An expired authorization or missing rights: an upload that can't start fails with that reason, to send again once the firm reconnects; a sending already at ANAF waits, and carries on once the firm reconnects, within its week. An upload whose answer was lost and that ANAF then calls a duplicate is looked up in SPV instead of failing.
- **ANAF's .zip is kept** in Convex storage: for an accepted invoice the XML with ANAF's signature, which is the invoice in law; for a rejected one its errors, which also show on the invoice. It counts as kept in `accounts/uploads.ts` and goes with the firm.
- **The invoice mirrors its latest sending** (`invoice.efactura`, now with `environment`). Only ANAF's real system counts: an invoice sent to the test system or the simulator, or rejected, is still to send and can still be cancelled; one uploading, being checked or accepted at ANAF can't be cancelled, only reversed by storno.
- **"Caută în SPV"** lists the firm's sent invoices of the last 60 days (`/listaMesajePaginatieFactura`, filter T), downloads the ones Devize has no sending for, and matches them to issued invoices by number and date: the invoices uploaded by hand before connecting count as accepted, with ANAF's .zip. It runs once on connecting and when a duplicate is reported; by hand at most every 10 minutes.

## Three places to send to

- **ANAF** (`api.anaf.ro/prod`) and **ANAF test** (`api.anaf.ro/test`) need the ANAF application. The test system takes the same certificate, and invoices there don't count in law: the right place for a firm's first try.
- **The simulator** (`efactura/simulator.ts`), on the deployment itself at `/anaf-sim/*` and only with `ANAF_SIMULATOR=on`, plays ANAF's sign-in, tokens, upload, status, .zip and list of messages in ANAF's formats, with no certificate and no ANAF application. It accepts an invoice 15 seconds after the upload, rejects one whose XML contains RESPINS or repeats an accepted invoice's number and date, and forgets uploads after a week. It is for development deployments and tests; production keeps it off.

## Consequences

- Until Marius registers the ANAF application and sets its two variables, nothing changes for firms: Setări → Facturare and the invoice page show the XML way, as before.
- SPV access belongs to people, not firms: a firm whose connecting person leaves reconnects with someone else's certificate.
- Sending to `/upload` for both firms and consumers keeps one path; `/uploadb2c` is left out.
- The tests run the whole way through the simulator (`efactura/simulator.test.ts`) and through a fake ANAF for failures (`efactura/send.test.ts`, `connection.test.ts`). Bun's fake timers also stop the timers convex-test runs scheduled functions on, so these tests move the clock with `setSystemTime` and run due steps by hand (`runScheduled` in `efactura/test.helper.ts`).
