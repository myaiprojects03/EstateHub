# Deploying EstateHub to Vercel

The app runs on Vercel and keeps its data in a hosted Supabase project. Nothing else is needed for the first deploy: no secret keys, no scheduled jobs.

## Before you start

- The code is on GitHub (repository `myaiprojects03/EstateHub`, branch `main`).
- The hosted Supabase project exists and has every migration applied (`npx supabase db push --remote`). Check with `npx supabase migration list --remote`: each row should show the same value under Local and Remote.
- A Vercel account. The free Hobby plan is enough, but it can only connect repositories owned by a personal GitHub account, not a GitHub organization (see `docs/LIMITS.md`).

## 1. Create the Vercel project

1. In Vercel choose **Add New... > Project** and import the `EstateHub` repository.
2. Leave the framework as **Next.js**. Leave the build and install commands as they are.
3. Open **Environment Variables** and add these (for Production, Preview and Development):

| Name | Value | Where to find it |
|------|-------|------------------|
| `NEXT_PUBLIC_SUPABASE_URL` | the project URL, like `https://<ref>.supabase.co` | Supabase dashboard > Project Settings > API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | the **publishable** key (starts with `sb_publishable_`) | Supabase dashboard > Project Settings > API Keys |
| `AI_PROVIDER` | `mock` | Uses the built-in writer. Change later when a real AI service is connected |

Never add the Supabase **secret** key (or `service_role` key) at this stage, and never give a secret a name that starts with `NEXT_PUBLIC_`: those values are sent to every visitor's browser.

4. Press **Deploy**. The first build takes a minute or two.

## 2. Tell Supabase the live address

Sign-up confirmation and password-reset emails send people back to the app, and Supabase only does that for addresses it has been told about.

In the Supabase dashboard open **Authentication > URL Configuration**:

- **Site URL**: the Vercel address, for example `https://estatehub.vercel.app`
- **Redirect URLs**: add `https://<your-vercel-address>/auth/callback`. To allow preview deployments too, add `https://*-<your-team>.vercel.app/auth/callback`.

Without this step, links in emails lead to an error page or to the wrong address.

## 3. Check it works

1. Open `https://<your-vercel-address>/api/health`. It must answer `{"status":"ok","app":"ok","supabase":"ok"}`. If it says `not_configured`, a variable is missing or misspelled in Vercel: fix it, then redeploy.
2. Open the home page and the sign-in page.
3. Create an account. New accounts are tenants.

## 4. Make the first administrator

In the Supabase dashboard open the **SQL Editor** and run this once, using the email you signed up with:

```sql
update public.profiles set role = 'admin' where email = 'you@example.com';
```

After that, sign in again and use the **Users** page to give other people their roles.

## 5. Add a login for each role, and the starter data

The live site starts empty. The starter data gives every role something to look at: 16 listings, leads, prospects, a lease with rent history, a rental application and four commissions.

1. In the Supabase dashboard open **Authentication > Users > Add user > Create new user**. Create these five accounts. Tick **Auto Confirm User** and choose your own password for each one (use a different password per account and keep them in a password manager):
   - `manager@estatehub.test`
   - `agent1@estatehub.test`
   - `agent2@estatehub.test`
   - `finance@estatehub.test`
   - `tenant@estatehub.test`

   Your own admin account stays as it is. These addresses cannot receive email, so a password reset will not work for them; to change a password, use the dashboard. If the dashboard refuses an address, use any address you like for that role, and replace it in `supabase/live/starter-data.sql` before running it.
2. Open the **SQL Editor**, paste the whole of `supabase/live/starter-data.sql` and press **Run**. It sets each account's name and role, then adds the starter data. It does all of it or nothing, and it refuses to run a second time.
3. Sign in as each role on the live site and check what it can see. The agents each see only their own leads, and the tenant sees only their own lease and application.

To rebuild the script after changing any starter file, run `node scripts/generate-live-starter.mjs`.

## 6. Connect a real AI service (optional)

Without this step the app writes drafts with its built-in writer. To use a real model, Groq has a free plan with no payment card (limits in `docs/LIMITS.md`).

1. Create a free account at `console.groq.com`.
2. Open **API Keys > Create API Key**, name it `estatehub` and copy it. Never paste it into chat or commit it.
3. Optional but recommended: in the console open **Data Controls** and switch on **Zero Data Retention**.
4. In Vercel open the project's **Settings > Environment Variables**. Change `AI_PROVIDER` from `mock` to `hosted`, and add:

| Name | Value |
|------|-------|
| `AI_BASE_URL` | `https://api.groq.com/openai/v1` |
| `AI_MODEL` | `openai/gpt-oss-20b` |
| `AI_API_KEY` | the key from step 2 (tick **Sensitive**) |
| `AI_REASONING_EFFORT` | `low` |

5. Open **Deployments**, choose the latest one, then **Redeploy**. Variables only apply to new deployments.
6. Sign in as an agent, open a listing, choose what to write in the AI card and press **Draft with AI**. The draft page should say it was written by the hosted AI service, and the check underneath should pass. Invented features are flagged and cannot be approved.

To go back to the built-in writer, set `AI_PROVIDER` to `mock` and redeploy.

## 7. Changing things later

- Every push to `main` deploys to the live address. Other branches get their own preview address.
- Changing a variable in Vercel only takes effect on the next deploy: use **Deployments > Redeploy**.
- A new database migration must be applied to the hosted project (`npx supabase db push --remote`) **before** the code that needs it goes live.

## If something goes wrong

| What you see | Usual cause |
|--------------|-------------|
| `/api/health` says `not_configured` | One of the two Supabase variables is missing in Vercel. Redeploy after fixing |
| `/api/health` says `unreachable` or `http_401` | The URL or publishable key is wrong, or the Supabase project is paused (free projects pause after a week without use: resume it in the dashboard) |
| Emails arrive but the link fails | The address is missing from Authentication > URL Configuration |
| Sign-up says "too many emails" | The free Supabase email service allows only a few messages an hour. Wait, or connect your own email service under Authentication > SMTP |
| Pages show an error with a reference number | Open the Vercel project's **Logs** and search for that number (logs are kept for only an hour on the free plan) |
