import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserBusiness } from "@/lib/get-user-business";
import { getPlan } from "@/lib/plans";
import type { BusinessMember } from "@/lib/types";
import InviteForm from "./invite-form";
import TeamMemberRow from "./team-member-row";

export default async function TeamPage({
  searchParams,
}: {
  searchParams: { error?: string };
}) {
  const { user, business, role } = await getUserBusiness();
  if (!user) redirect("/login");
  if (!business) redirect("/onboarding");
  if (role !== "owner") redirect("/dashboard");

  const plan = getPlan(business.plan_tier);

  const supabase = createClient();
  const { data } = await supabase
    .from("business_members")
    .select("*")
    .eq("business_id", business.id)
    .order("created_at", { ascending: true });
  const members = (data ?? []) as BusinessMember[];

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-2xl">Team</h1>
      <p className="mb-8 text-sm text-ink-muted">
        Anyone on the team can help with knowledge, conversations, and orders. Payment details and
        business settings stay owner-only.
      </p>

      {/* The success message is shown by InviteForm itself (it also clears the email box). */}
      {searchParams.error && (
        <p role="alert" className="mb-4 rounded-sm border border-gold/40 bg-gold-dim px-3.5 py-2.5 text-sm text-ink">
          {searchParams.error}
        </p>
      )}

      {plan.teamEnabled ? (
        <InviteForm businessId={business.id} />
      ) : (
        <div className="card mb-8 p-5 md:p-6">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="font-medium text-ink">Team accounts</span>
            <span className="rounded-sm bg-gold-dim px-1.5 py-0.5 font-mono text-[10px] text-gold">
              Growth plan+
            </span>
          </div>
          <p className="text-sm text-ink-muted">
            Inviting staff is available on Growth and Business plans.{" "}
            <Link href="/dashboard/billing" className="underline underline-offset-2">
              Upgrade to unlock
            </Link>
            .
          </p>
        </div>
      )}

      <ul className="space-y-3">
        {members.map((m) => (
          <TeamMemberRow key={m.id} member={m} currentUserId={user.id} viewerIsOwner />
        ))}
      </ul>

      {plan.teamEnabled && (
        <p className="mt-6 text-xs text-ink-muted">
          When they sign up using the exact email you invited, they're automatically added — no
          separate business setup on their end.
        </p>
      )}
    </div>
  );
}
