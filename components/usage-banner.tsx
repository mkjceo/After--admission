import Link from "next/link";

// Plan-limit notice for the owner. Calm yellow from 80% of the month's included conversations,
// red at 100% (the AI stops replying to customers; their messages still reach the inbox).
// Pass `href` where the person can act (owner, not already on the billing page); staff cannot
// open Billing, so they are told to ask the owner instead.
export default function UsageBanner({
  used,
  included,
  href,
  staffView = false,
}: {
  used: number;
  included: number;
  href?: string;
  staffView?: boolean;
}) {
  if (!(included > 0) || used < 0) return null;
  // Integer maths: no rounding surprises at exactly 80%.
  const atLimit = used >= included;
  const nearLimit = used * 5 >= included * 4;
  if (!nearLimit) return null;

  const action = href ? (
    <Link
      href={href}
      className="flex min-h-[44px] shrink-0 items-center font-medium underline underline-offset-2 sm:justify-end"
    >
      Go to billing
    </Link>
  ) : null;
  const staffNote = staffView ? <span className="font-medium"> Ask the owner to upgrade.</span> : null;

  if (atLimit) {
    return (
      <div
        role="alert"
        className="mb-6 flex flex-col gap-2 rounded-sm border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
      >
        <p>
          <span className="font-medium">
            You have used {used.toLocaleString()} of {included.toLocaleString()} conversations this month.
          </span>{" "}
          Your AI is paused for customers until you upgrade or the month resets. New messages still reach your inbox.
          {staffNote}
        </p>
        {action}
      </div>
    );
  }

  return (
    <div
      role="status"
      className="mb-6 flex flex-col gap-2 rounded-sm border border-gold/40 bg-gold-dim px-3.5 py-3 text-sm text-ink sm:flex-row sm:items-center sm:justify-between sm:gap-4"
    >
      <p>
        You have used {used.toLocaleString()} of {included.toLocaleString()} conversations this month. When they run out,
        your AI pauses for customers until you upgrade or the month resets.
        {staffNote}
      </p>
      {action}
    </div>
  );
}
