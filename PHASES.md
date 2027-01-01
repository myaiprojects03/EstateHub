# EstateHub: Phases and Progress Tracker

Source: EstateHub Developer Brief (Unsa Alam, December 2026).
Stack: Next.js (App Router, TypeScript) + Supabase (Postgres, Auth, Storage) + replaceable AI provider. Deployment to Vercel is planned for Phase 6.

Status key: `[ ]` not started, `[~]` in progress, `[x]` done.

## Progress at a glance

| Phase | Name | Status |
|-------|------|--------|
| 0 | Foundation | [x] |
| 1 | Login, roles and CRM | [x] |
| 2 | Listings and search | [x] |
| 3 | Rentals and documents | [x] |
| 4 | Commissions and dashboard | [x] |
| 5 | AI tools | [x] |
| 6 | Deployment and hardening | [~] |
| 7 | Handover | [ ] |

Rule: a phase is only "done" when its exit checks pass locally. Deployment is handled in Phase 6.

---

## Deployment-readiness rules (apply to every phase)

We do not deploy until Phase 6, but the code is written so it can be deployed to Vercel without rework.

1. **No local disk writes.** Vercel functions have a read-only, ephemeral filesystem. All uploads go to Supabase Storage, never to `/public` or `fs`.
2. **Cloud Supabase for the live site.** A local Supabase instance is fine for development, but Vercel cannot reach it. Migrations live in `supabase/migrations` and are applied to a hosted project.
3. **Secrets only in environment variables.** Set in Vercel project settings. `.env.local` is git-ignored; `.env.example` lists every variable with no values. The Supabase service-role key is server-only and never prefixed `NEXT_PUBLIC_`.
4. **Large uploads bypass our functions.** Vercel limits request body size on functions, so documents and CSVs upload straight to Supabase Storage (signed upload URLs), then are processed from there.
5. **Time-limited functions.** Long work (CSV import, AI calls) must be chunked or streamed. Check the current Vercel function duration limit for the chosen plan before Phase 2.
6. **Scheduled reminders use Vercel Cron** (follow-ups, lease renewals) calling a protected route. Checked: the Hobby plan allows one run per day at most, so reminders are a daily digest (see `docs/LIMITS.md`).
7. **AI provider must work from Vercel.** A local model cannot be reached from Vercel, so the provider interface has: a hosted free-tier provider for the live site, a deterministic built-in writer for tests, and an optional local provider for development only.
8. **Build must be clean.** `next build`, type-check and lint pass with no errors in CI before every deploy. Use `@supabase/ssr` for cookie-based auth so middleware and server components work on Vercel.
9. **Preview deployments.** Each branch gets a Vercel preview; only `main` goes to the live site URL.
10. **Check current free-plan limits first** (Vercel and Supabase), as the brief requires. Record what we found in `docs/LIMITS.md`.

---

## Phase 0: Foundation

Goal: a clean, working app skeleton that runs locally. No deployment yet.

- [x] Create Next.js app (TypeScript, App Router, Tailwind), ESLint (Prettier not added; optional)
- [x] Initialise git repo, `.gitignore`, `.env.example`
- [x] Supabase project structure: `supabase/migrations`, `supabase/seed`
- [x] Supabase client helpers (browser, server, middleware) via `@supabase/ssr`
- [x] Health route that checks the Supabase connection (reports `not_configured` until keys are set)
- [x] `docs/LIMITS.md` with current Vercel and Supabase free-plan limits (re-check in Phase 6)
- [x] CI check: install, lint, type-check, build

Exit checks: lint, typecheck and build pass; app runs locally; health route responds.

## Phase 1: Login, roles and CRM

Brief modules: CRM and agents.

- [x] Set up Supabase for development (hosted dev project `estatehub-dev`) and confirm `/api/health` returns ok
- [x] Hosted dev project has the migrations and a first admin (done by you; admin screens confirmed working on the hosted project)
- [x] Auth: sign-in, sign-out, sign-up (verified in browser)
- [x] Password reset: verified end to end locally (email link, new password, old password rejected). On the hosted project the built-in email service allows only a few emails an hour, so testing it there waits for a custom email provider (Phase 6)
- [x] Roles: Agent, Manager, Finance, Tenant, Admin (profiles table + role)
- [x] Row Level Security on every table, with automated policy tests (37 tests, `npm run test:db`)
- [x] Admin screen: manage users and roles (verified in browser)
- [x] Leads: capture form, pipeline stages (verified in browser)
- [x] Lead assignment by manager and in-app follow-up reminders (verified in browser: assigned an unassigned lead, it appeared for that agent, an overdue follow-up showed on the dashboard and cleared when marked done)
- [x] Prospecting list with consent and opt-out status (verified in browser: consent granted shows OK to contact, recording an opt-out flips it to Do not contact)
- [x] Audit log table, written by database triggers, with an admin viewer (verified in browser)
- [x] Agent scorecard: leads, response time, viewings, deals, revenue (verified in browser)
- [x] Mobile-friendly layout (checked at phone width on the leads page)

Exit checks: an agent cannot open another agent's lead (tested); a lead moves enquiry to closed deal; all five role logins work (agent, manager, admin, finance and tenant checked locally; admin checked on the hosted project).

Carried to later phases: daily follow-up reminder email and a keep-alive request for the Supabase free plan's inactivity pause (both Phase 6, with the email provider and the once-a-day Vercel cron).

## Phase 2: Listings and search

- [x] Listings: photos (private Supabase Storage bucket, signed URLs), status, owner (verified in browser: add, make cover, remove, delete listing removes its files)
- [x] Photos are shrunk to 1600px in the browser before upload (an 8.7 MB PNG became 1.1 MB); non-image files are refused with a clear message
- [x] Search by area, price, type, features, bedrooms, bathrooms, status and text, with sorting and paging (verified in browser)
- [x] Buyer matching in both directions: matching listings on a lead, matching buyers and renters on a listing (budget, area, sale vs rent, available only; verified in browser and in tests)
- [x] CSV and JSON import: upload to Storage, preview with problem rows explained, then import; re-importing updates instead of duplicating (verified in browser). Starter listings and starter CSV download included
- [x] South African starter data: 16 listings in ZAR across six cities, local seed generated from the same file as the starter listings
- [x] No scraping of Property24 or Private Property (import accepts files you supply; the page says so)
- [x] Access rules with tests: 45 listing tests (82 database tests in total) plus 36 unit tests (`npm test`, now in CI)
- [x] Mobile layout checked at phone width on list, detail, new and import pages

Exit checks: search filters return correct results (checked against known data); CSV import works locally (create, update, bad rows reported); photos load (signed URLs).

Notes:
- Listings are for agents, managers and admins. Finance and tenants cannot see them. Whether tenants browse rentals is decided in Phase 3.
- Agents see all published listings but can only edit their own; another agent's drafts are hidden. Managers and admins see and edit everything.
- Starter listings have no photos. Phase 6 starter data should add some for the live site.
- The hosted project needs `npx supabase db push --remote` for the new listings migration.

## Phase 3: Rentals and documents

- [x] Tenant application form that works on a phone: browse available rentals, start a draft, save and come back, submit with consent (verified in browser at 375px wide)
- [x] Document upload to a private Storage bucket (PDF or photo, 10 MB each, up to 10). Photos are shrunk in the browser (a 9 MB PNG became 1.8 MB); corrupt files are refused with a clear message. ID document and proof of income are required before submitting
- [x] Access by role: the applicant, the listing's agent, managers and admins can open a file; other agents, finance and other tenants cannot (404). Files are never public: each click makes a 60-second signed link, and staff opens are written to the audit log
- [x] Review and approval: start review, approve, or decline with a note; the applicant sees the decision and can withdraw
- [x] Approved application becomes a lease: monthly rent schedule is generated, the rental is marked as let, payments are recorded per month, overdue and part-paid rent is flagged, leases can be renewed (new rent applies to the added months) or ended
- [x] Renewal reminders: leases ending within 60 days show on the dashboard and as a "Renewals due" list on the Leases page
- [x] Deletion on request (POPIA): the applicant asks, an admin erases from Privacy requests; files are removed, personal details are scrubbed, an ERASE entry is logged. The audit log never holds the personal details, so erasure is complete
- [x] Tests: 89 rental tests (171 database tests in total) and 64 unit tests

Exit checks (both verified in browser against the local database): a tenant submitted an application with an ID photo and a PDF on a phone-sized screen; a different agent and an invalid document ID both get 404 on another person's file, and finance cannot see applications.

Notes:
- Tenants see rentals through a limited view that hides the street address and the owner. Finance has read-only access to leases and rent, and none to applications.
- Documents are encrypted at rest by Supabase Storage (the platform's own encryption). There is no extra per-file encryption in the app.
- A lease keeps its tenant name and property details as a financial record, so erasing an application does not remove the lease. A listing with applications or a lease cannot be deleted; set it to Withdrawn instead.
- Rent is charged in full for each calendar month (no proration for a part first or last month). Money is stored as integer cents.
- Found and fixed during browser checks: starting an application failed because the select rule could not see a row created in the same statement. It is now covered by a test.
- Not done here, moved to Phase 6: the daily Vercel Cron job and reminder email for renewals (the in-app list is built), plus starter documents on the live site.
- The hosted project needs `npx supabase db push --remote` for BOTH the listings and the rentals migrations.
- Starter data (`03_dev_rentals.sql`): Sipho's active lease on the Berea townhouse (rent overdue, ends within 60 days) and a submitted application on the Brooklyn flat.

## Phase 4: Commissions and dashboard

- [x] Configurable splits between agency and agents: commission plans (rate, agent's share, VAT rate and mode). One plan is the default; managers and admins can put an individual agent on a different plan
- [x] VAT handling, amounts stored as integer cents: VAT can be added on top of the commission or included in it. All arithmetic is whole cents with halves rounded up, and the agent's share plus the agency's share always equals the commission exactly
- [x] Approval before payout (Finance), with change history: closing a lead as won creates a commission that needs approval. Finance (or an admin) approves, rejects (reason required), reopens, withdraws an approval (reason required) or marks it paid. Every step is in a history that shows who did it and when, and the table is also in the audit log
- [x] Hand-calculated test sheet committed as test fixtures: `src/lib/commission-test-sheet.json`, 11 cases with the working shown. The database tests are generated from it (`node scripts/commission-sheet-sql.mjs`), and a unit test fails if they drift apart
- [x] Dashboard: pipeline by stage, listings by status, rentals (applications, leases, rent overdue) and commissions (needs approval, approved, paid this year). It follows the same access rules, so an agent only counts their own leads and commissions
- [x] Report: by agent and by month for a period, and a CSV download
- [x] Tests: 91 commission tests (262 database tests in total) and 91 unit tests

Exit checks (both verified against the local database, in the browser): the totals in the sheet come out exactly in the database and in the app's own calculator; an agent closed a lead as won in the app and a commission needing approval appeared (and was linked from the lead); finance approved a waiting commission and the history shows who did it. An agent gets a 404 on another agent's commission, and a manager closing a lead with no agent gets a clear message.

Notes:
- The agent's share is worked out on the commission **before** VAT. VAT is paid over to SARS, so it is not part of either share.
- A rental deal uses whatever deal value is entered on the lead, for example the first year's rent.
- A lead cannot be closed as won without an assigned agent (there would be nobody to pay). Changing the deal value or the agent while the commission is still waiting recalculates it. Once it is approved or paid, the lead is locked: finance has to withdraw the approval first. Moving a lead out of "closed won" voids a waiting commission, and closing it again brings the same commission back.
- Managers and admins manage plans. Only finance and admins decide on commissions; a manager can view but not approve.
- Changing a plan only affects deals closed afterwards. Each commission keeps a copy of the plan it was worked out with.
- A commission is kept, with the lead's name, if the lead is erased on request. It is a financial record.
- The report groups by the month the deal was closed (Johannesburg time), not the payment date.
- Reference numbers (CM-00001) can skip numbers: a number is used up even if the change that asked for it is rolled back.
- Finance cannot see the lead pipeline on the dashboard (leads are not theirs to see); they get rent and commissions.
- Starter data (`04_dev_commissions.sql`): a "Senior agent" plan for agent1, and four commissions: paid, approved, and two needing approval.
- The hosted project needs `npx supabase db push --remote` for the rentals AND the commissions migrations.

## Phase 5: AI tools

- [x] AI provider interface (hosted provider, built-in writer, optional local): one small interface (`src/lib/ai/types.ts`) with three providers chosen by `AI_PROVIDER`. `mock` (the default) needs no key and no network and writes from fixed templates, so it can only repeat the facts it is given. `hosted` and `local` share one client for any OpenAI-compatible API (a hosted service, or a local model server such as Ollama); only `AI_BASE_URL`, `AI_MODEL` and `AI_API_KEY` change
- [x] Property descriptions and social posts from listing facts only: a description, or a Facebook, Instagram or LinkedIn post, written from a short allow-list of fields (type, suburb, city, province, price, rooms, sizes and the ticked feature tags). The listing's title, description, street address, owner and notes are never read
- [x] Agent review and approve step before any draft is used: every draft is saved as a suggestion that the agent reads, edits and approves or discards. Approving a description makes it the listing's description in the same database step; approving a post or message just unlocks "Copy text". A reviewed draft can no longer be changed, and the AI's original wording is kept next to the final text
- [x] Suggested follow-up messages, never sent automatically: a WhatsApp message or email for an open lead, written from the person's first name, what they want, their stage, the preferred areas and days since last contact. Nothing in the app can send a message; the agent copies it and sends it themselves. Leads that opted out of marketing get no suggestion
- [x] Guard: no identity documents or tenant details in any prompt (tested): prompts are built field by field (never from a whole row), then scanned for emails, phone numbers, ID-style numbers, long digit runs and document words, and for the exact private values of the people involved (owner name, owner contact, street address, a lead's email, phone and surname). Anything found stops the request before it is sent. Tenants, applications, documents and leases are not reachable from the AI code at all
- [x] Check for invented features (compare draft to listing facts): every draft is compared with the facts. It flags features that are not on the listing, wrong bedroom, bathroom, parking and size numbers, wrong prices, things a listing cannot say (jacuzzi, renovations, nearby schools, finishes) and placeholders or private data in the text. If the first draft has problems the AI is asked once more; whatever is left is shown to the agent, and **a draft with any problem cannot be approved**. The check runs again against the listing as it is at approval time
- [x] Tests: 43 database tests (305 in total) and 32 unit tests (123 in total)

Exit checks (verified in the browser against the local database): a draft written with a jacuzzi, "sea views", "close to the shops", a wrong bedroom count and a wrong price was flagged on all five and could not be approved; after the text was corrected the approval went through and the listing's description changed. Nothing is sent or posted anywhere. An opted-out lead gets no suggestion, and an existing draft for them cannot be approved.

Notes:
- The check reads words, not meaning. It is strict on purpose: "no pool" is flagged as a pool mention, and the agent rewords it. It cannot judge whether a sentence is true, so reading the draft is still the agent's job. Place names are not verified.
- Drafts are visible to the agent who asked for them and to managers and admins. Finance and tenants have no access. Drafts are discarded, not deleted, and disappear with their listing or lead.
- Each person can create 40 drafts in 24 hours (a database rule), which keeps a free AI plan safe.
- The "What the AI was told" box on every draft shows exactly the facts that were sent.
- The hosted provider has not been run against a live service yet (no key in this build); it is covered by tests with a stand-in server. Connecting a real one, and checking that service's current free limits (the brief asks for this), is in Phase 6.
- The hosted project needs `npx supabase db push --remote` for the AI drafts migration.

## Phase 6: Deployment and hardening

Goal: the finished app is live on Vercel, production-configured and verified.
(First deployment happens here. Earlier phases are built and tested locally.)

- [ ] **You:** create the GitHub repo, Vercel project and hosted Supabase project
- [ ] First deploy; confirm `/api/health` returns ok on the live URL
- [ ] Production Supabase project: all migrations applied, RLS confirmed on every table
- [ ] Production environment variables set in Vercel (no secrets in the repo; service-role key server-only)
- [ ] Storage buckets configured: private and encrypted for documents, listing photos as intended
- [ ] Vercel Cron jobs live and protected (follow-up and lease-renewal reminders)
- [~] Hosted AI provider connected and working from Vercel: free-plan limits checked on Groq's own pages (`docs/LIMITS.md`), client supports `AI_REASONING_EFFORT`, steps in `docs/DEPLOYMENT.md` section 6; waiting for the account, key and Vercel settings
- [~] Seed starter data and one login per role on the live site: script ready (`supabase/live/starter-data.sql`, steps in `docs/DEPLOYMENT.md`); waiting for the accounts to be created and the script run
- [x] POPIA review: consent, role-based access, audit log, deletion on request (written up in `docs/POPIA.md`; fixes need `npx supabase db push --remote` on the hosted project before the matching code goes live)
- [ ] Full end-to-end run of all five acceptance criteria on the live URL, including on a phone
- [~] Security pass: dependency audit (0 issues), security headers, no exposed keys and themed error pages that show no internals are done locally (`docs/DEPLOYMENT.md`); recheck the headers on the live URL
- [ ] Final production deploy from `main` and stable live URL

Exit checks: all five brief acceptance criteria pass on the live URL; every role login works; no secrets in the repository.

## Phase 7: Handover

Goal: everything the brief lists under "What to hand over", packaged. No new features.

- [ ] Source code in a clean, tagged release
- [ ] Setup guide (README): local setup, Supabase migrations, env vars, Vercel deployment steps
- [ ] `.env.example` complete
- [ ] Starter data and seed scripts documented
- [ ] Live site link with a login for each role
- [ ] Screenshots of each module and role
- [ ] Short walkthrough video
- [ ] Final check: someone else can follow the guide and get a working copy

Exit checks: all handover items delivered and the setup guide works from a fresh clone.

---

## Change log

| Date | Note |
|------|------|
| 2026-12-28 | Plan created from the developer brief |
| 2026-12-28 | Phase 0 code scaffolded and verified locally (lint, typecheck, build, health route) |
| 2026-12-30 | Phase 1 built and checked locally: roles, access rules with tests, auth, leads pipeline, prospects, scorecard, admin users and audit log. Then: hosted database set up, remaining screens clicked through, password reset verified, login form keeps the email after a failed attempt. Daily reminder email carried to Phase 6 |
| 2026-12-30 | Phase 2 built and checked locally: listings with photos, search, two-way buyer matching, CSV/JSON import with preview, starter data. Fixed during checks: deleting a listing left its photo file behind (storage rule now lets managers clean up), and cancelled imports left uploads behind |
| 2026-12-30 | Phase 3 built and checked locally: tenant applications with documents, review and approval, leases and rent tracking, POPIA erasure. Fixed during checks: starting an application failed on `insert ... returning` |
| 2026-12-30 | Phase 4 built and checked locally: commission plans and VAT, approval with history, test sheet shared by the database and the app, dashboard for pipeline, listings, rentals and commissions, report with CSV. Seed data and wording checked in the browser as finance, agent and manager |
| 2026-12-29 | Deployment deferred to Phase 6 by request; Phase 0 closed as local-only foundation |
| 2026-12-28 | Added Phase 6 (Deployment and hardening); Handover is now Phase 7, the last |
