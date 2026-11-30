"use client";

import type { BusinessMember } from "@/lib/types";
import { removeTeamMember } from "@/lib/actions";
import { useAction } from "@/components/use-action";
import ActionError from "@/components/action-error";

function displayName(member: BusinessMember, isMe: boolean): string {
  if (member.invited_email) return isMe ? `${member.invited_email} (you)` : member.invited_email;
  // The owner's own row has no invited_email (they didn't get invited, they created the business).
  if (isMe) return member.role === "owner" ? "You (owner)" : "You";
  return member.role === "owner" ? "Owner" : "Team member";
}

export default function TeamMemberRow({
  member,
  currentUserId,
  viewerIsOwner,
}: {
  member: BusinessMember;
  currentUserId: string;
  viewerIsOwner: boolean;
}) {
  const { run, isPending, error } = useAction();
  const isMe = member.user_id === currentUserId;
  const name = displayName(member, isMe);
  // Only the owner can remove people, never the owner's own row, and never yourself.
  const canRemove = viewerIsOwner && member.role !== "owner" && !isMe;

  function handleRemove() {
    const who = member.invited_email ?? "this team member";
    if (!window.confirm(`Remove ${who} from your team? They will lose access to this business right away.`)) return;
    run(() => removeTeamMember(member.id));
  }

  return (
    <li className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="break-words font-medium text-ink">{name}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="rounded-sm bg-teal-dim px-2 py-0.5 font-mono text-xs text-teal">{member.role}</span>
          <span className="text-xs text-ink-muted">
            {member.status === "active" ? "Active" : "Invited — waiting for them to sign up"}
          </span>
        </div>
      </div>
      {canRemove && (
        <div className="sm:shrink-0">
          <button
            type="button"
            disabled={isPending}
            onClick={handleRemove}
            aria-label={`Remove ${member.invited_email ?? "team member"}`}
            className="btn-secondary min-h-[44px] w-full px-4 text-xs text-ink-muted sm:w-auto"
          >
            {isPending ? "Removing..." : "Remove"}
          </button>
          <ActionError message={error} className="mt-2" />
        </div>
      )}
    </li>
  );
}
