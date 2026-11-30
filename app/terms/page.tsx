import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service | SAMA",
  description: "The rules for using SAMA.",
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="mb-3 text-xl">{title}</h2>
      <div className="space-y-3 text-sm leading-relaxed text-ink">{children}</div>
    </section>
  );
}

function List({ children }: { children: React.ReactNode }) {
  return <ul className="list-disc space-y-2 pl-5">{children}</ul>;
}

export default function TermsPage() {
  return (
    <main>
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <Link href="/" className="font-display text-lg font-medium text-ink">
          SAMA
        </Link>
        <nav className="flex items-center gap-3">
          <Link href="/privacy" className="px-3 py-2 text-sm text-ink-muted hover:text-ink">
            Privacy
          </Link>
        </nav>
      </header>

      <article className="mx-auto max-w-2xl px-6 pb-20 pt-6">
        <p className="mb-6 rounded-md border border-gold bg-gold-dim px-4 py-3 text-sm font-medium text-ink">
          Draft template, have a lawyer review before relying on it.
        </p>

        <h1 className="mb-2 text-4xl">Terms of Service</h1>
        <p className="text-sm text-ink-muted">Last updated: [insert date]</p>

        <div className="mt-6 space-y-3 text-sm leading-relaxed text-ink">
          <p>
            These terms are the rules for using SAMA. By creating an account, or by chatting with a
            business&apos;s assistant, you agree to them. If you do not agree, please do not use the service.
          </p>
        </div>

        <Section title="1. What the service is">
          <p>
            SAMA lets a business set up an AI assistant that answers its customers&apos; questions using
            information the business provides, and gives the business a dashboard to see conversations, reply, and track
            usage. The service is run by [Company legal name] (&ldquo;we&rdquo;, &ldquo;us&rdquo;).
          </p>
        </Section>

        <Section title="2. Who can use it">
          <p>
            You must be at least 18 to open a business account. If you sign up for a business, you confirm you are allowed
            to act for it. Keep your login details safe. You are responsible for what happens under your account.
          </p>
        </Section>

        <Section title="3. If you are a business owner">
          <List>
            <li>
              You are responsible for the information you give the AI: products, prices, policies and answers. Keep it
              accurate and up to date.
            </li>
            <li>
              The AI can make mistakes. Check your conversations and orders, and correct anything the AI got wrong.
            </li>
            <li>
              You are responsible for how you use your customers&apos; conversations and personal data, including meeting
              the data protection laws that apply to you, such as the Nigeria Data Protection Act 2023.
            </li>
            <li>
              We do not process payments between you and your customers. Payment links or bank details you add are shared
              as information only.
            </li>
          </List>
        </Section>

        <Section title="4. If you are chatting with a business's assistant">
          <List>
            <li>You are talking to an AI. Sometimes the business may step in and reply itself.</li>
            <li>
              Replies are general information, not professional advice. Check anything important, such as prices,
              availability, delivery and payment details, with the business.
            </li>
            <li>Any purchase or agreement is between you and the business. We are not a party to it.</li>
            <li>Please do not share passwords, PINs, card numbers or other sensitive details in the chat.</li>
          </List>
        </Section>

        <Section title="5. Plans and billing">
          <p>
            Business plans have a monthly base price that includes a number of conversations, and a per-conversation charge
            beyond that, in naira. Current prices and included amounts are shown in your dashboard. [Payment timing, taxes,
            refunds, failed payments and how price changes are notified, to be confirmed.]
          </p>
        </Section>

        <Section title="6. What you must not do">
          <List>
            <li>Use the service for anything illegal, fraudulent, harassing or misleading.</li>
            <li>Use it to send spam, or to collect other people&apos;s personal data without a lawful reason.</li>
            <li>Try to break, overload, or get around the security or usage limits of the service.</li>
            <li>Upload content you do not have the right to use.</li>
            <li>Present the AI as a human, or use it in a way that hides that it is an AI.</li>
          </List>
        </Section>

        <Section title="7. Content and ownership">
          <p>
            Businesses keep ownership of the information and content they add. You give us permission to store and process
            it, and to send it to our service providers, only as needed to run the service for you. We keep ownership of the
            SAMA software, design and brand.
          </p>
        </Section>

        <Section title="8. The service as it is">
          <p>
            We work to keep the service running, but we cannot promise it will always be available or error-free, and AI
            replies may be inaccurate or incomplete. We may change or stop parts of the service; if a change affects
            paying businesses in a significant way, we will tell them in advance where we reasonably can.
          </p>
        </Section>

        <Section title="9. Suspending or ending an account">
          <p>
            You can stop using the service at any time. We may suspend or close an account that breaks these terms, is
            used to harm others, or is unpaid. [Describe notice period and what happens to data after closing; see the
            Privacy Policy on retention.]
          </p>
        </Section>

        <Section title="10. Limits on our responsibility">
          <p>
            To the extent the law allows, we are not responsible for losses that come from AI replies, from a business&apos;s
            own information or decisions, from service interruptions, or from things outside our control. [Lawyer to set
            the liability cap and any exclusions that apply under Nigerian law.]
          </p>
        </Section>

        <Section title="11. Governing law">
          <p>These terms are governed by the laws of the Federal Republic of Nigeria. [Confirm, and add how disputes are handled.]</p>
        </Section>

        <Section title="12. Changes to these terms">
          <p>
            We may update these terms. We will change the date at the top, and tell business owners about significant
            changes by email or in the dashboard. Continuing to use the service after a change means you accept it.
          </p>
        </Section>

        <Section title="13. Contact">
          <p>
            [Company legal name]
            <br />
            [Registered address]
            <br />
            [contact email]
          </p>
        </Section>
      </article>
    </main>
  );
}
