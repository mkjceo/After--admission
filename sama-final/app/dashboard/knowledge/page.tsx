import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getUserBusiness } from "@/lib/get-user-business";
import FlashMessage from "@/components/flash-message";
import KnowledgeForm from "./knowledge-form";
import KnowledgeList from "./knowledge-list";
import KnowledgeGapsList from "./knowledge-gaps-list";
import type { KnowledgeGap, KnowledgeItem } from "@/lib/types";

const PAGE_SIZE = 100;
const MAX_LIMIT = 1000;

// ?limit= is how many items to show; "Show more" asks for PAGE_SIZE more. Anything that is not
// a sensible number falls back to the first page.
function parseLimit(raw: string | string[] | undefined): number {
  const n = Number(Array.isArray(raw) ? raw[0] : raw);
  if (!Number.isInteger(n) || n < PAGE_SIZE) return PAGE_SIZE;
  return Math.min(n, MAX_LIMIT);
}

export default async function KnowledgePage({
  searchParams,
}: {
  searchParams: { error?: string; limit?: string };
}) {
  const { user, business } = await getUserBusiness();
  if (!user) redirect("/login");
  if (!business) redirect("/onboarding");

  const supabase = createClient();
  const limit = parseLimit(searchParams.limit);

  // One extra row tells us whether there is more to show, without a separate count query.
  const { data: rows } = await supabase
    .from("knowledge_items")
    .select("*")
    .eq("business_id", business.id)
    .order("created_at", { ascending: false })
    .range(0, limit);
  const hasMore = (rows?.length ?? 0) > limit;
  const items = (rows ?? []).slice(0, limit);

  const { data: gaps } = await supabase
    .from("knowledge_gaps")
    .select("*")
    .eq("business_id", business.id)
    .eq("resolved", false)
    .order("occurrences", { ascending: false })
    .limit(10);

  return (
    <div className="max-w-3xl">
      <h1 className="mb-1 text-2xl">AI knowledge</h1>
      <p className="mb-8 text-sm text-ink-muted">
        Everything here is what your AI knows and will tell customers. Nothing else.
      </p>

      {gaps && gaps.length > 0 && <KnowledgeGapsList gaps={gaps as KnowledgeGap[]} />}

      {/* The success message is shown by KnowledgeForm itself (it also resets the form). */}
      <FlashMessage kind="error" code={searchParams.error} />

      <KnowledgeForm businessId={business.id} userId={user.id} />
      <KnowledgeList items={items as KnowledgeItem[]} />

      {hasMore && (
        <div className="mt-4 text-center">
          <Link
            href={`/dashboard/knowledge?limit=${Math.min(limit + PAGE_SIZE, MAX_LIMIT)}`}
            scroll={false}
            className="btn-secondary min-h-[44px] w-full sm:w-auto"
          >
            Show more
          </Link>
        </div>
      )}
    </div>
  );
}
