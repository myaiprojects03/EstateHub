import Link from "next/link";

export const metadata = { title: "Privacy notice | EstateHub" };

// A plain-language notice under the Protection of Personal Information Act (POPIA).
// Public: anyone can read it without signing in. Keep it in step with docs/POPIA.md.
export default function PrivacyPage() {
  return (
    <div className="auth-theme flex flex-1 flex-col bg-[#f3eee4] text-[#26231f]">
      <header className="border-b border-[#e6dfd0]">
        <div className="mx-auto flex w-full max-w-5xl items-center px-5 py-4">
          <Link href="/" className="font-display text-2xl font-medium tracking-tight">
            EstateHub
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 space-y-6 px-5 py-12 text-[15px] leading-relaxed">
        <h1 className="font-display text-4xl font-medium">Privacy notice</h1>
        <p>
          EstateHub is used by a real estate agency to manage listings, leads, rentals and commissions. This page
          explains what personal information it keeps, why, who can see it and how to have it deleted.
        </p>

        <section className="space-y-2">
          <h2 className="font-display text-2xl font-medium">What is kept, and why</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <strong>Account:</strong> your name, email address and role, so you can sign in and see the right
              pages.
            </li>
            <li>
              <strong>Enquiries and prospects:</strong> name, contact details and what you are looking for, with a
              record of whether you agreed to be contacted and when. You can opt out of contact at any time.
            </li>
            <li>
              <strong>Rental applications:</strong> your details, your employer and income, and the documents you
              upload (such as an ID and proof of income), only to assess the application.
            </li>
            <li>
              <strong>Leases and rent:</strong> tenant name, phone number and payment history for the lease.
            </li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-2xl font-medium">Who can see it</h2>
          <p>
            Only staff who need it: an agent sees their own leads and listings, finance sees commissions, and
            managers and administrators see more. A tenant sees only their own lease and application. Uploaded
            documents are stored privately and encrypted. They open only for the people allowed to review them, and
            every time one is opened it is recorded.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-2xl font-medium">What is never shared</h2>
          <p>
            Identity documents and tenant details are never sent to an AI service. Where AI is used to suggest a
            property description or a follow-up message, it receives only property facts and a first name, and a
            person reviews every suggestion before it is used. The AI service may process that text outside South
            Africa and does not keep it by default. People who opted out of marketing get no suggested
            messages.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-2xl font-medium">Asking for your information to be deleted</h2>
          <p>
            You can ask at any time. Applicants can request deletion from their application. For anything else, ask
            the agency that runs this site and an administrator will carry it out. Deleting removes your personal
            details and any stored files. Records the agency must keep, such as a lease, rent payments or a
            commission, stay as financial records. Each deletion is written to an audit log that holds no personal
            details.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="font-display text-2xl font-medium">Questions and complaints</h2>
          <p>
            Contact the agency that runs this site and ask for its Information Officer. You can also complain to the
            Information Regulator of South Africa.
          </p>
        </section>

        <p>
          <Link href="/" className="underline">
            Back to EstateHub
          </Link>
        </p>
      </main>
    </div>
  );
}
