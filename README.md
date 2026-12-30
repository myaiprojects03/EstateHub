# EstateHub

Real estate management platform for a South African agency: leads, listings, rentals and commissions, with AI help for marketing. Uses synthetic data only.

Stack: Next.js (App Router, TypeScript, Tailwind), Supabase (Postgres, Auth, Storage), deployed on Vercel.

Project plan and progress: see [PHASES.md](PHASES.md). Platform limits: see [docs/LIMITS.md](docs/LIMITS.md).

## Run locally

Requires Node 22 or newer.

```bash
npm install
cp .env.example .env.local   # then fill in the Supabase values
npm run dev
```

Open http://localhost:3000. Check the Supabase connection at http://localhost:3000/api/health (200 = ok, 503 = not configured or unreachable).

## Checks

```bash
npm run lint
npm run typecheck
npm run build
```

The same three run in CI on every push and pull request.

## Deployment

Planned for Phase 6. The setup and deployment steps will be added here at handover.


