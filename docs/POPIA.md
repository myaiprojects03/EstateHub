# POPIA review

This is the Phase 6 review of how EstateHub handles personal information under the Protection of Personal Information Act (POPIA). The brief names four principles and one rule for the AI:

> Follow POPIA principles: consent, role-based access, audit log, and deletion on request. No identity documents or tenant details go to the AI.

Reviewed on 1 January 2027 against the code in this repository. No real people, properties or accounts are used anywhere in the project. The starter data uses no real people.

## What personal information is kept

| Where | What | Why | Who can see it |
|-------|------|-----|----------------|
| Accounts (`profiles`) | Name, email, role | Sign in and show the right pages | The person; admins |
| Leads | Name, email, phone, budget, areas, notes, consent record | Follow up an enquiry | The assigned agent; managers; admins |
| Prospects | Name, email, phone, consent status, opt-out | Prospecting list | The agent who added them; managers; admins |
| Rental applications | Name, phone, employer, income, occupants, message, uploaded documents | Assess an application | The applicant; the agent who manages the listing; managers; admins |
| Leases and rent | Tenant name and phone, rent history | Run the lease | The tenant; the agent; managers; finance; admins |
| Listings | Owner name and contact | Manage the property | The agent; managers; admins |
| Commissions | Buyer name (as it was when the deal closed), amounts | Pay commission | The agent; finance; managers; admins |

## The four principles

### 1. Consent: met

- **Leads:** a tick box records consent, the time and how it was given (for example "verbal at a viewing"). A database rule stops a lead being marked as consented without a date.
- **Prospects:** consent status (granted, requested, refused, unknown) and an opt-out. "OK to contact" is computed by the database and is true only when consent was granted and the person has not opted out.
- **Applications:** an application cannot be submitted without ticking consent. The wording says what the details are used for and that deletion can be requested.
- **Marketing opt-out for leads:** the AI writer never suggests a message for a lead who opted out. *Fixed in this review:* staff had no way to record that opt-out. Each lead now has a Privacy section with a "Record marketing opt-out" button.
- **Notice:** *Added in this review:* a public privacy notice at `/privacy` (what is kept, why, who sees it, how to have it deleted, who to complain to). It is linked from the sign-up page and from the application consent text.

### 2. Role-based access: met

- Every table has row-level security, and the `anon` role has no access at all. 17 of 17 tables checked.
- The database tests (321 of them, all passing) check who can and cannot read or change records. An agent cannot open another agent's leads, commissions or AI drafts. A tenant sees only their own lease and application. Finance cannot read leads or listings.
- Uploaded documents live in private storage buckets (10 MB and file-type limits). Files open only through a link that expires after 60 seconds, and only for people the rules allow. Opening a document is written to the audit log.
- Security headers, HTTPS-only, no exposed keys and zero known dependency vulnerabilities (`npm audit`) were checked in the same phase.

### 3. Audit log: met, after a fix

- A database trigger records who changed what and when, on every business table. Only admins can read it, and nobody can change or delete entries through the app.
- **Problem found:** for accounts, leads, prospects, leases, listings, commissions and AI drafts the log kept a complete copy of each row, including names, emails, phone numbers and owner details. Because the log cannot be edited, a person erased on request would still have been in it. The Privacy page wrongly claimed otherwise.
- **Fixed** in migration `20270104000001_privacy_hardening.sql`: those tables now record what changed and who did it, but leave the personal columns out, and the entries already written were scrubbed. Rental applications and their documents were already handled this way.
- **Side effect:** an edit that only changes a person's name or phone number no longer produces a log entry, because the log does not hold those fields. Changes to stage, consent, role, amounts and status are still recorded.

### 4. Deletion on request: met for applications, leads and prospects

- **Applications:** the applicant asks, an admin erases from Privacy requests. The files are removed, the personal details are cleared, a reference and status remain, and an erase entry is logged.
- **Leads and prospects:** *Added in this review.* Until now the database allowed an admin to delete them, but nothing in the app did it, and the delete left copies in the audit log. An admin can now erase a lead (on its page) or a prospect (on the Prospects page). A lead's notes, follow-ups and AI drafts go with it. Each erasure is logged with no personal details. The database tests check that nothing about the person is left in the audit log afterwards.
- **Kept on purpose:** leases, rent records and commissions stay after an erasure, because a business must keep financial records. The lease keeps the tenant's name and phone, and a commission keeps the buyer's name. The privacy notice says this.

## The AI rule: met

- Prompts are built from a short allow-list. A property description gets only property facts, never the owner's name or contact. A follow-up message gets a lead's first name, what they are looking for and their stage.
- A privacy guard then blocks any prompt that contains an email address, phone number, long number (ID, account or card), the name of an identity document, or the exact private details of the people involved. Nothing is sent when it triggers.
- Nothing the AI writes is used until a person reviews it, and the output is checked for invented features.
- Tenant applications, income figures and uploaded documents are not part of any prompt.
- A first name is still personal information. With a hosted AI service connected, lead first names and property facts leave the app. The service used for the live site is Groq: it does not keep request data by default, zero data retention can be switched on in its Data Controls, and its data is handled in the United States (a transfer outside South Africa, which POPIA allows with comparable protection). An agency that does not want first names to leave its systems can use the local model option or the built-in writer instead.

## Still open: decisions for the agency, not code

1. **Retention.** Nothing deletes data automatically. The agency should decide how long to keep lost leads, declined or withdrawn applications, and prospects who never gave consent, and erase them on that schedule.
2. **Tenant accounts.** Erasing an application does not remove the tenant's account (name and email). While a lease refers to it, the account cannot be deleted. After the lease and the required record-keeping period, an admin can remove it in the Supabase dashboard under Authentication.
3. **Where the data lives.** Vercel serves the app from Mumbai, and the Supabase project runs in the region chosen when it was created. POPIA allows data to be held outside South Africa when the recipient gives comparable protection, but the agency should choose the region on purpose (Supabase offers one in Cape Town) and say so in its notice.
4. **Information Officer.** POPIA requires the agency to appoint and register one. The notice tells people to ask for them. Add a name and address once one exists.
5. **Breach process.** POPIA requires telling the Information Regulator and the people affected as soon as possible after a breach. The agency needs a written process. The audit log and the Vercel and Supabase logs are the starting evidence (Vercel keeps runtime logs for only an hour on the free plan).

## Applying the fixes to the live project

The fixes include a database migration. It must be applied to the hosted project **before** the new code goes live, or the new buttons will fail:

```
npx supabase db push --remote
```

Then run `npx supabase test db` locally to confirm all 321 database tests still pass.
