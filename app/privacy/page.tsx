import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy | SAMA",
  description: "What SAMA collects, why, and who can see it.",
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

export default function PrivacyPage() {
  return (
    <main>
      <header className="mx-auto flex max-w-5xl items-center justify-between px-6 py-6">
        <Link href="/" className="font-display text-lg font-medium text-ink">
          SAMA
        </Link>
        <nav className="flex items-center gap-3">
          <Link href="/terms" className="px-3 py-2 text-sm text-ink-muted hover:text-ink">
            Terms
          </Link>
        </nav>
      </header>

      <article className="mx-auto max-w-2xl px-6 pb-20 pt-6">
        <p className="mb-6 rounded-md border border-gold bg-gold-dim px-4 py-3 text-sm font-medium text-ink">
          Draft template, have a lawyer review before relying on it.
        </p>

        <h1 className="mb-2 text-4xl">Privacy Policy</h1>
        <p className="text-sm text-ink-muted">Last updated: [insert date]</p>

        <div className="mt-6 space-y-3 text-sm leading-relaxed text-ink">
          <p>
            SAMA lets a business set up an AI assistant that answers its customers&apos; questions. This page
            explains what information is collected, why, and who can see it, in plain language.
          </p>
          <p>It covers two groups of people: customers who chat with a business&apos;s assistant, and business owners who have an account with us.</p>
        </div>

        <Section title="1. Who we are">
          <p>
            [Company legal name], [registered address], Nigeria (&ldquo;we&rdquo;, &ldquo;us&rdquo;). You can reach us at
            [privacy contact email].
          </p>
        </Section>

        <Section title="2. What we collect">
          <p className="font-medium">If you chat with a business&apos;s assistant</p>
          <List>
            <li>
              <span className="font-medium">Your chat messages.</span> What you type, the replies you get (from the AI, or
              from the business itself if its staff step in), any images shared in the chat, and when each message was
              sent. If you type personal details such as your name, phone number, address or order details, they are
              stored as part of the message.
            </li>
            <li>
              <span className="font-medium">An anonymous device ID.</span> A random code (and the ID of your conversation)
              is saved in your browser so your chat is still there if you refresh or come back. It is not your name,
              phone number or email, and we do not ask you to create an account. Clearing your browser&apos;s site data
              removes it from your device; it does not delete messages already stored on our side.
            </li>
            <li>
              <span className="font-medium">Things taken from the chat for the business.</span> The business&apos;s
              dashboard may show orders the assistant captured from a confirmed purchase and questions the assistant
              could not answer. These come from what you wrote.
            </li>
          </List>

          <p className="pt-2 font-medium">If you are a business owner</p>
          <List>
            <li>
              <span className="font-medium">Account data:</span> your email address and sign-in details, which are handled
              by our sign-in provider.
            </li>
            <li>
              <span className="font-medium">Business profile and content:</span> business name, description, location,
              working hours, links, images and colours, plus the products, prices, FAQs and policies you add for the AI to
              use, and any payment instructions (such as payment links or bank details) you want the AI to share. We do not
              process payments for your customers.
            </li>
            <li>
              <span className="font-medium">Team members, plan and usage records:</span> who you give access to, your
              subscription plan, and how many conversations and messages your assistant handles.
            </li>
            <li>
              <span className="font-medium">Notification details:</span> if you turn on push notifications, the
              information your device gives us so we can send them.
            </li>
          </List>

          <p className="pt-2 font-medium">Everyone</p>
          <List>
            <li>
              <span className="font-medium">Technical and error information.</span> If the app crashes, we log the error
              message, the page it happened on and a reference code. Our hosting and service providers may also log
              technical details such as IP address and browser type to keep the service running and secure. [Confirm what is
              actually logged.]
            </li>
          </List>
        </Section>

        <Section title="3. The assistant is an AI">
          <p>
            Replies from a business&apos;s assistant are written by an AI system, not by a person. Sometimes the business
            may step in and reply itself. To write a reply, your message, the conversation so far and the business&apos;s
            information are sent to an AI service provider ([currently Groq, confirm]) that processes them and returns a
            reply.
          </p>
          <p>
            AI can be wrong. Check anything important, such as prices, availability, delivery and payment details, with the
            business directly. Please do not put passwords, PINs, card numbers or other sensitive information in the chat.
          </p>
        </Section>

        <Section title="4. How we use information">
          <List>
            <li>To run the chat service and show each conversation to the business it belongs to.</li>
            <li>To let the AI answer using the business&apos;s own information.</li>
            <li>To measure usage and bill business owners.</li>
            <li>To keep the service secure, prevent abuse, and find and fix problems.</li>
            <li>To meet legal obligations.</li>
          </List>
          <p>[Confirm before publishing: we do not sell personal data, and we do not use chat messages to advertise to you.]</p>
        </Section>

        <Section title="5. Who can see your conversations">
          <List>
            <li>
              <span className="font-medium">The business you are chatting with,</span> including anyone the business has
              given access to its dashboard. It can read the conversation and reply to you.
            </li>
            <li>
              <span className="font-medium">Us,</span> only as needed to run, support and secure the service.
            </li>
            <li>
              <span className="font-medium">Service providers that help us run it:</span> our database, sign-in and
              backend provider ([Supabase, confirm]), our website host ([Vercel, confirm]), our AI provider (see section 3)
              and [any payment provider used for subscriptions].
            </li>
            <li>
              <span className="font-medium">Authorities,</span> where the law requires it.
            </li>
          </List>
          <p>Other businesses using SAMA cannot see your conversation.</p>
          <p>
            For customer chats, the business decides how the conversation is used and is responsible for that use, so ask
            the business about its own practices. For business owners&apos; account data, we decide how it is used.
            [Lawyer to confirm how these roles are described under the NDPA.]
          </p>
        </Section>

        <Section title="6. How long we keep it">
          <List>
            <li>Chat messages: [period, e.g. 12 months after the last message], or until the business deletes them, whichever is sooner. [Confirm what deletion options exist.]</li>
            <li>Business account data: while the account is open, and for [period] afterwards for billing and legal records.</li>
            <li>Error logs: [period].</li>
            <li>The anonymous device ID in your browser: until you clear your browser&apos;s site data.</li>
          </List>
        </Section>

        <Section title="7. Where data is stored">
          <p>
            Our providers may store and process data outside Nigeria. [Describe where, and the safeguards used for
            transfers.]
          </p>
        </Section>

        <Section title="8. Your rights and the Nigeria Data Protection Act 2023">
          <p>
            This policy is written with the Nigeria Data Protection Act 2023 (NDPA) in mind. It is a draft: nothing on this
            page is a statement or guarantee that we comply with the NDPA or any other law.
          </p>
          <p>
            Depending on the situation, the NDPA gives people rights over their personal data, which can include asking what
            we hold about them, getting a copy, correcting it, asking for it to be deleted, objecting to or restricting
            certain uses, withdrawing consent, and rights about decisions made only by automated means. [Lawyer to confirm
            the list.]
          </p>
          <p>
            To use these rights, email [privacy contact email]. Because chat messages belong to a conversation with a
            business, we may need to involve that business. If you are unhappy with how your data is handled, you can also
            complain to the Nigeria Data Protection Commission.
          </p>
        </Section>

        <Section title="9. Security">
          <p>
            We use reasonable technical and organisational measures, such as encrypted connections and access controls, to
            protect information. No system is completely secure, so we cannot promise absolute security.
          </p>
        </Section>

        <Section title="10. Children">
          <p>
            The service is not meant for people under 18. If you think a child has used it, contact us at [privacy contact
            email]. [Confirm the age threshold and any parental-consent requirements.]
          </p>
        </Section>

        <Section title="11. Changes to this policy">
          <p>
            If we change this policy we will update the date at the top. If a change is significant, we will tell business
            owners by email or in the dashboard.
          </p>
        </Section>

        <Section title="12. Contact">
          <p>
            [Company legal name]
            <br />
            [Registered address]
            <br />
            [privacy contact email]
          </p>
        </Section>
      </article>
    </main>
  );
}
