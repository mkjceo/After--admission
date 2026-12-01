"use client";

import { useState } from "react";
import { inviteTeamMember } from "@/lib/actions";
import SubmitButton from "@/components/submit-button";
import { useSuccessReset } from "@/components/use-success-reset";

// The email box lives in a child that remounts on resetKey: a successful invite clears it. A
// failed invite does not remount it, and the input is controlled, so what was typed stays.
function InviteFields({ businessId }: { businessId: string }) {
  const [email, setEmail] = useState("");

  return (
    // Stacks on phones (full-width field, full-width button); side by side from sm up.
    <form
      action={inviteTeamMember}
      className="card mb-8 flex flex-col gap-3 p-5 sm:flex-row sm:items-end md:p-6"
    >
      <input type="hidden" name="business_id" value={businessId} />
      <div className="min-w-0 flex-1">
        <label className="field-label" htmlFor="invited_email">
          Invite by email
        </label>
        <input
          className="field-input min-h-[44px]"
          id="invited_email"
          name="invited_email"
          type="email"
          inputMode="email"
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          maxLength={254}
          placeholder="staffmember@email.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
      </div>
      <SubmitButton pendingText="Inviting..." className="btn-primary w-full sm:w-auto">
        Invite
      </SubmitButton>
    </form>
  );
}

export default function InviteForm({ businessId }: { businessId: string }) {
  // Clears the email box after a successful invite (see use-success-reset.ts).
  const { resetKey, notice } = useSuccessReset();

  return (
    <>
      {notice && (
        <p role="status" className="mb-4 rounded-sm border border-teal/30 bg-teal-dim px-3.5 py-2.5 text-sm text-teal">
          {notice}
        </p>
      )}
      <InviteFields key={resetKey} businessId={businessId} />
    </>
  );
}
