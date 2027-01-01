# Platform limits (free plans)

Checked on 2026-12-28 from the official pages linked below. Re-check before relying on them, because plans change (Groq last checked 2027-01-01).

## Vercel (Hobby plan)

Source: https://vercel.com/docs/limits and https://vercel.com/docs/cron-jobs/usage-and-pricing

| Limit | Value | What it means for EstateHub |
|-------|-------|-----------------------------|
| Function max duration | 300 s (5 min), default and max | Enough for CSV import and AI calls, but still chunk long work |
| Function memory / CPU | 2 GB / 1 vCPU | Fine |
| Cron jobs | Once per day minimum; runs somewhere within the scheduled UTC hour | Follow-up and lease-renewal reminders must be a **daily digest**, not minute-level. Expressions that run more often fail the deployment |
| Cron jobs per project | 100 | Fine |
| Deployments | 100 per hour and 100 per day | Fine; avoid deploy loops |
| Environment variables | 64 KB total per deployment | Fine |
| Runtime logs retained | 1 hour | Use the audit log in the database, not Vercel logs, for anything that must be kept |
| Git organizations | Hobby cannot connect repos owned by a Git organization | Use a personal GitHub repo, or a Vercel team |
| Request body size for functions | **Not confirmed in the pages read; verify at https://vercel.com/docs/functions/limitations before Phase 2** | Plan already sends documents and CSVs straight to Supabase Storage, so this should not matter |

Hobby is intended for personal, non-commercial use. A portfolio project fits; a real agency launch would need Pro. Confirm in Vercel's terms.

## Supabase (Free plan)

Source: https://supabase.com/pricing

| Limit | Value | What it means for EstateHub |
|-------|-------|-----------------------------|
| Active projects | 2 | One project for the live site; use local Supabase for development |
| Pausing | Free projects pause after 1 week of inactivity | **The live site will go down if nobody uses it for a week.** Resume it from the dashboard before showing it, or add a daily keep-alive request |
| Database size | 500 MB | Plenty for a portfolio project |
| File storage | 1 GB | Keep photos and documents small; compress listing images |
| Egress | 5 GB / month (+5 GB cached) | Fine for a portfolio project |
| Monthly active users | 50,000 | Fine |
| Compute | Shared CPU, 500 MB RAM | Fine |

## Groq (Free plan), the hosted AI service

Checked on 2027-01-01 on Groq's own rate-limit, model and data pages (console.groq.com/docs). Groq cut its free limits on 14 December 2026, so re-check your own numbers on the console's Limits page.

| Item | Limit | What it means for us |
|------|-------|----------------------|
| Cost | Free, no payment card | A free account stops at its caps; it is never billed |
| Model | `openai/gpt-oss-20b` (also `gpt-oss-120b`) | Older Llama models are no longer on the free plan |
| Requests | 10 a minute, 100 a day | About 100 drafts a day for the whole organization. The app's own limit is 40 drafts per 24 hours per person |
| Tokens | 8 000 a minute, 200 000 a day | A draft uses roughly 1 000 to 2 000 tokens, so about 5 drafts a minute |
| Data | Not kept by default; zero data retention can be switched on in Data Controls | Lead first names and property facts only are sent. Data is handled in the United States |
| Limit reached | Answers with an error (429) | The app shows "The AI service is busy or its free limit is used up" and the built-in writer is a fallback by changing one setting |

## Decisions that follow from these limits

1. Reminders run as one **daily** Cron job per type (follow-ups, lease renewals), not real-time.
2. Keep Supabase alive: a daily Cron call to `/api/health` also stops the 1-week pause. Add it in Phase 1 with the other Cron work.
3. Compress listing photos on upload and cap document size, to stay inside 1 GB storage.
4. Audit trail lives in Postgres, because Vercel keeps runtime logs for only 1 hour.
