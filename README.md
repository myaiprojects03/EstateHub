# EstateHub

Real estate management platform for a South African agency: leads, listings, rentals and commissions, with AI help for marketing. Contains no real people, properties or accounts.

Stack: Next.js (App Router, TypeScript, Tailwind), Supabase (Postgres, Auth, Storage), deployed on Vercel.

Project plan and progress: see [PHASES.md](PHASES.md). Putting the app online: see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). Privacy review: see [docs/POPIA.md](docs/POPIA.md). Platform limits: see [docs/LIMITS.md](docs/LIMITS.md).

## Run locally

Requires Node 22 or newer.

```bash
npm install
cp .env.example .env.local   # then fill in the Supabase values
npm run dev
```

Open http://localhost:3000. Check the Supabase connection at http://localhost:3000/api/health (200 = ok, 503 = not configured or unreachable).

## Database

The schema lives in `supabase/migrations` and is applied in order. Access rules are enforced in the database (Row Level Security), not only in the app.

### Local database (needs Docker Desktop)

```bash
npx supabase start     # first run downloads images
npx supabase db reset  # applies migrations and the starter data
npm run test:db        # runs the database tests (access rules, listings, rentals, documents, storage, matching, commissions, AI drafts)
npx supabase stop
```

`supabase/seed/01_dev_users.sql` creates one test login per role plus starter leads, for the local database only. The logins and the shared dev password are listed at the top of that file.

`supabase/seed/02_dev_listings.sql` adds 16 South African listings, shared between the two agents. It is generated from `src/lib/sample-feed.ts` (the same data as the import page's starter listings). After changing that file, run `node scripts/generate-listing-seed.mjs`.

`supabase/seed/03_dev_rentals.sql` adds rental starter data for the tenant login: an active lease with some rent overdue and an application waiting for review. Uploaded documents are not seeded, so upload a PDF or photo as the tenant to try opening it as an agent.

`supabase/seed/04_dev_commissions.sql` adds a second commission plan and four commissions (paid, approved, and two waiting for finance to approve), so the dashboard and the Commissions pages have something to show.

The commission test sheet lives in `src/lib/commission-test-sheet.json` (hand-calculated, with the working shown). The database tests for it are generated from the sheet: after changing it, run `node scripts/commission-sheet-sql.mjs`.

To run the app against the local database, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to the values `npx supabase status` prints, for example in a `.env.local` file (it overrides `.env`).

### Hosted project

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push --remote
```

The hosted project has no starter data. To fill it with starter listings, sign in as an agent, manager or admin and use Listings → Import → Preview starter listings.

New sign-ups are tenants. To make the first admin, run this once in the Supabase dashboard SQL editor, using the email you signed up with:

```sql
update public.profiles set role = 'admin' where email = 'you@example.com';
```

After that, admins promote other users on the Users page.

## AI tools

Agents can ask for a property description or a Facebook, Instagram or LinkedIn post on a listing, and a suggested WhatsApp or email follow-up on a lead. Every draft is reviewed, checked against the listing facts and approved by the agent; nothing is sent or posted automatically. Private details (owner, contact, tenant and identity data) are never sent to the AI.

By default the app uses a built-in `mock` writer that needs no key. To use a real model, set `AI_PROVIDER` to `hosted` or `local` and the matching variables in `.env.local` (see `.env.example`). Any OpenAI-compatible service works, so the model can be swapped without code changes.

## Checks

```bash
npm run lint
npm run typecheck
npm test        # unit tests (CSV reading, listing validation, import rules, rentals, commission sums against the test sheet, the AI privacy guard and invented-feature check)
npm run build
```

The same four run in CI on every push and pull request. `npm run test:db` needs the local Supabase stack, so it is run locally.

## Deployment

Planned for Phase 6. The setup and deployment steps will be added here at handover.


