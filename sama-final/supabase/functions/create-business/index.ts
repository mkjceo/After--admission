import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}

function slugify(name: string) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)+/g, "").slice(0, 40) || "business";
  return base + "-" + Math.random().toString(36).slice(2, 6);
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Not authenticated" }, 401);

    const userClient = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: { user }, error: userErr } = await userClient.auth.getUser();
    if (userErr || !user) return json({ error: "Not authenticated" }, 401);

    let payload: Record<string, unknown>;
    try {
      payload = await req.json();
    } catch {
      return json({ error: "Invalid JSON" }, 400);
    }
    const name = typeof payload.name === "string" ? payload.name.trim() : "";
    const industry = typeof payload.industry === "string" ? payload.industry.trim() : "";
    const description = typeof payload.description === "string" ? payload.description.trim() : "";
    if (!name || name.length > 80) return json({ error: "Business name is required (max 80 characters)" }, 400);
    if (industry.length > 100) return json({ error: "Industry is too long (max 100 characters)" }, 400);
    if (description.length > 600) return json({ error: "Description is too long (max 600 characters)" }, 400);

    const serviceClient = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!);

    // One OWNED business per user (being staff somewhere else does not count). If they already own one (double-tap, retry, back button),
    // return it instead of creating a duplicate.
    const { data: existing } = await serviceClient
      .from("business_members")
      .select("business_id")
      .eq("user_id", user.id)
      .eq("status", "active")
      .eq("role", "owner")
      .order("created_at", { ascending: true })
      .limit(1);
    if (existing && existing.length > 0) return json({ business_id: existing[0].business_id, existing: true });

    let business: { id: string } | null = null;
    let lastError: string | null = null;
    for (let attempt = 0; attempt < 3 && !business; attempt++) {
      const { data, error } = await serviceClient
        .from("businesses")
        .insert({
          owner_id: user.id,
          name,
          industry: industry || null,
          description: description || null,
          slug: slugify(name),
        })
        .select("id")
        .single();
      if (data) business = data;
      else lastError = error?.message ?? "unknown error";
    }
    if (!business) {
      console.error("create-business: insert failed:", lastError);
      return json({ error: "Could not create business" }, 500);
    }

    const { error: memberErr } = await serviceClient.from("business_members").insert({
      business_id: business.id,
      user_id: user.id,
      invited_email: (user.email ?? "owner").toLowerCase(),
      role: "owner",
      status: "active",
    });

    if (memberErr) {
      console.error("create-business: member insert failed:", memberErr.message);
      // Don't leave an orphaned business behind.
      await serviceClient.from("businesses").delete().eq("id", business.id);
      return json({ error: "Could not create business" }, 500);
    }

    return json({ business_id: business.id });
  } catch (_err) {
    return json({ error: "Internal error" }, 500);
  }
});
