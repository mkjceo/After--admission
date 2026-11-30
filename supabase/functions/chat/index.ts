import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const GROQ_API_KEY = Deno.env.get("GROQ_API_KEY");
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const VAPID_PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY");
const VAPID_PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY");
const SITE_URL = Deno.env.get("SITE_URL"); // e.g. https://your-app.vercel.app - used only to build the /order/<id> status link

// ---- Limits (tune freely) -------------------------------------------------
const MAX_MESSAGE_CHARS = 1000;
const MAX_TEST_HISTORY = 20;
const MAX_HISTORY_CONTENT_CHARS = 2000;
// Nigerian mobile carriers put many customers behind one public IP (carrier-grade NAT), so the
// per-IP limits are deliberately generous; the per-business ceiling is the real billing guard.
const LIMIT_MESSAGES_PER_IP = { max: 120, windowSeconds: 600 };     // per IP + business
const LIMIT_NEW_CONVOS_PER_IP = { max: 25, windowSeconds: 600 };    // per IP + business
const LIMIT_NEW_CONVOS_PER_BUSINESS = { max: 300, windowSeconds: 3600 }; // billing-abuse ceiling
const LIMIT_TEST_PER_USER = { max: 30, windowSeconds: 600 };
const LIMIT_IMAGES_PER_BUSINESS = { max: 40, windowSeconds: 3600 }; // customer photo uploads are the priciest call
const TEXT_MODEL = "openai/gpt-oss-120b";
const VISION_MODEL = "qwen/qwen3.8-27b"; // Groq's vision-capable model, used only when a photo is attached (checked live 2026-09-24; llama-4-scout was deprecated by Groq on 2026-07-17)
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // must match the customer-uploads storage bucket's file_size_limit
const IMAGE_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const PHASH_RE = /^[0-9a-f]{16}$/;
// Out of 64 bits - kept identical to lib/perceptual-hash.ts on the client, since a hash computed
// there must mean the same thing here.
const DHASH_MATCH_THRESHOLD = 8;
// When no exact photo match is found and the business has only a couple of product photos,
// those are attached alongside the customer's photo so the model compares them directly rather
// than guessing from a text description. Kept small: Groq allows at most 3 images per request,
// and one of those is always the customer's own photo.
const MAX_REFERENCE_PHOTOS = 2;

function hammingDistanceHex(a: string, b: string): number {
  if (a.length !== b.length) return Infinity;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}

function parseTag(text: string, tagName: string): string | null {
  const match = text.match(new RegExp(`\\[${tagName}:([^\\]]+)\\]`));
  return match ? match[1].trim() : null;
}

function parseOrderTag(text: string): { item?: string; quantity?: string; delivery?: string } | null {
  const match = text.match(/\[ORDER:([^\]]+)\]/);
  if (!match) return null;
  const parts: Record<string, string> = {};
  for (const piece of match[1].split(";")) {
    const [key, ...rest] = piece.split("=");
    if (key && rest.length) parts[key.trim().toLowerCase()] = rest.join("=").trim();
  }
  return parts;
}

function currentWATTime(): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Lagos",
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(new Date());
}

type Business = {
  id: string;
  name: string;
  ai_tone: string;
  ai_instructions: string | null;
  working_hours: string | null;
};

type KnowledgeRow = {
  type: string;
  title: string;
  content: string;
  price: number | null;
  currency: string;
  image_url: string | null;
  image_phash: string | null;
};
type PaymentRow = { method_type: string; label: string | null; link: string | null; bank_name: string | null; account_name: string | null; account_number: string | null };

type PhotoContext = {
  // Set when a perceptual-hash match already confirmed which product this is - the model is
  // told the answer outright rather than asked to look and guess.
  confirmedMatch?: { title: string; price: number | null; currency: string };
  // Set when a small number of the business's own product photos are attached alongside the
  // customer's photo for direct visual comparison (see MAX_REFERENCE_PHOTOS).
  referenceCount?: number;
} | null;

function buildSystemPrompt(
  business: Business,
  knowledge: KnowledgeRow[],
  paymentMethods: PaymentRow[],
  photoContext: PhotoContext = null
): string {
  const knowledgeText = knowledge
    .map((k) => {
      const base =
        k.type === "product" && k.price != null
          ? `- ${k.title}: ${k.content} (Price: ${k.currency} ${k.price})`
          : `- ${k.title}: ${k.content}`;
      return k.image_url ? `${base} [photo available: ${k.image_url}]` : base;
    })
    .join("\n");

  const paymentText = paymentMethods
    .map((p) => {
      if (p.method_type === "bank_transfer") {
        return `- Bank transfer${p.label ? ` (${p.label})` : ""}: ${p.bank_name}, Account name: ${p.account_name}, Account number: ${p.account_number}`;
      }
      const platform = p.method_type === "paystack_link" ? "Paystack" : "Flutterwave";
      return `- ${p.label || `Pay by card (${platform})`}: ${p.link}`;
    })
    .join("\n");

  return `You are the customer-facing AI assistant for "${business.name}". Tone: ${business.ai_tone}.
${business.ai_instructions ? `Rules from the business owner: ${business.ai_instructions}` : ""}

Right now it is ${currentWATTime()} (West Africa Time).
${
  business.working_hours
    ? `The business's stated working hours are: ${business.working_hours}. If it's currently outside those hours, or the customer asks whether you're open, let them know naturally and mention roughly when the business will be back, based on the hours above and the current time given. Still try to help with their question either way.`
    : "No working hours have been set - don't mention hours unless asked, and if asked, say you're not sure of exact hours."
}

Here is everything you know about this business. Only use this information - never invent prices, policies, or facts that aren't listed here:
${knowledgeText || "No information has been added yet - let the customer know the business is still setting up."}

Payment options available. Share the relevant one only if the customer wants to pay or asks how to pay - we never process payment ourselves, we only pass along the business's own payment details:
${paymentText || "No payment methods have been set up yet - if asked, say the business will share payment details shortly."}

If a customer asks to see a product, asks what it looks like, or asks for a picture, and that product has a photo available above, end your reply with a tag on its own using the EXACT url shown for it: [IMAGE: exact-url-here]. Only do this when a photo is genuinely available and relevant to what was just asked.

If the customer writes in Nigerian Pidgin English, or mixes Pidgin and English, reply naturally in that same style rather than switching to formal English.

If the customer clearly confirms they want to buy something and you have enough detail, end your reply with a tag on its own in this exact format: [ORDER: item=...; quantity=...; delivery=...]. Only use this once purchase intent is clearly confirmed, never while they're just asking or browsing. Never invent an order link or order number yourself - the system adds the real one automatically after your message is sent.

If the customer explicitly asks to speak to a human, owner, or agent, or if you don't know the answer, say so clearly in your reply and end it with the exact tag NEEDS_HUMAN.
${
  photoContext?.confirmedMatch
    ? `The customer has attached a photo. It has already been confirmed by an exact image match to be your product "${photoContext.confirmedMatch.title}"${photoContext.confirmedMatch.price != null ? ` (price: ${photoContext.confirmedMatch.currency} ${photoContext.confirmedMatch.price})` : ""}. State this confidently and do not contradict or second-guess it - but still respond naturally to whatever the customer actually asked, which may be more than just "what is this".`
    : photoContext && (photoContext.referenceCount ?? 0) > 0
      ? `The customer has attached a photo. You have also been given ${photoContext.referenceCount} reference photo(s) of this business's own products, each labeled with its name and price, appearing right after the customer's photo in the order given. Compare the customer's photo directly against these and say which one (if any) it matches, using its exact name and price - don't guess beyond what the photos actually show.`
      : photoContext
        ? "The customer has attached a photo. Look at it and try to match it to one of the items listed above by name - if you find a match, tell them its name and price; if nothing matches closely, say so plainly and ask a clarifying question rather than guessing."
        : ""
}${
  photoContext
    ? " If the photo shows nudity, graphic violence, or anything else inappropriate, do not describe or engage with that content - just say you're not able to help with that image and ask them to describe in words what they're looking for."
    : ""
}

When it would genuinely help the customer move forward - for example after answering a question, or when there are a few obvious next things they might want - end your reply with a tag on its own in this exact format: QUICK_REPLIES:[option one|option two|option three]. Use at most 4 short options (a few words each), in the customer's own language/style. Skip this tag entirely most of the time; only add it when the options are genuinely useful, never as a habit and never alongside the ORDER or NEEDS_HUMAN tags on the same reply.`;
}

type ChatContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
type ChatMessage = { role: string; content: string | ChatContentPart[] };

async function callGroq(chatMessages: ChatMessage[], model: string = TEXT_MODEL) {
  return fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${GROQ_API_KEY}` },
    body: JSON.stringify({ model, messages: chatMessages, max_tokens: 500, temperature: 0.4 }),
  });
}

function decodeImageDataUrl(dataUrl: string): { bytes: Uint8Array; mime: string; ext: string } | null {
  const match = dataUrl.match(IMAGE_DATA_URL_RE);
  if (!match) return null;
  const mime = `image/${match[1]}`;
  const ext = match[1] === "jpeg" ? "jpg" : match[1];
  try {
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return { bytes, mime, ext };
  } catch {
    return null;
  }
}

// Diagnostics only. Never log customer text or model output here (error_logs is not
// access-controlled per tenant and has no retention).
async function logDiagnostic(supabase: ReturnType<typeof createClient>, message: string, path = "chat") {
  try {
    await supabase.from("error_logs").insert({ source: "server", message: message.slice(0, 1500), path });
  } catch {
    // Never let logging itself break the request
  }
}

function clientIp(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-real-ip") ??
    (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() ??
    "unknown"
  ) || "unknown";
}

// true = allowed. Fails OPEN if the limiter itself errors (availability over strictness).
async function allow(
  supabase: ReturnType<typeof createClient>,
  key: string,
  limit: { max: number; windowSeconds: number }
): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("check_rate_limit", {
      p_key: key,
      p_limit: limit.max,
      p_window_seconds: limit.windowSeconds,
    });
    if (error) {
      await logDiagnostic(supabase, `rate limiter error: ${error.message}`, "rate_limit");
      return true;
    }
    return data === true;
  } catch {
    return true;
  }
}

async function notifyOwner(
  supabase: ReturnType<typeof createClient>,
  businessId: string,
  businessName: string,
  customerMessage: string,
  conversationId: string
) {
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return;

  let webpush;
  try {
    webpush = (await import("npm:web-push@3.6.7")).default;
    webpush.setVapidDetails("mailto:admin@example.com", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  } catch (err) {
    await logDiagnostic(supabase, `web-push module failed to load: ${err instanceof Error ? err.message : String(err)}`, "notifyOwner");
    return;
  }

  const { data: subs, error: subsErr } = await supabase
    .from("push_subscriptions")
    .select("id, endpoint, p256dh, auth")
    .eq("business_id", businessId);

  if (subsErr) {
    await logDiagnostic(supabase, `Subscription lookup failed: ${subsErr.message}`, "notifyOwner");
    return;
  }
  if (!subs || subs.length === 0) return;

  const payload = JSON.stringify({
    title: `${businessName}: a customer needs you`,
    body: customerMessage.slice(0, 120),
    url: `/dashboard/conversations?id=${conversationId}`,
  });

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
      } catch (err) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
    })
  );
}

// Returns the signed-in user id for a Bearer token, or null.
async function callerUserId(supabase: ReturnType<typeof createClient>, req: Request): Promise<string | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return null;
  return data.user.id;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  let body: Record<string, any>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Invalid JSON" }, 400);
  }
  const { public_key, customer_ref, conversation_id, action, history: testHistory } = body;
  let message = typeof body.message === "string" ? body.message.trim() : "";

  // An optional customer photo, sent as a data URL (e.g. "data:image/jpeg;base64,..."). Decoded
  // and size-checked here, before any database work, so a bad upload fails cheaply.
  const rawImage = typeof body.image === "string" ? body.image.trim() : null;
  let decodedImage: { bytes: Uint8Array; mime: string; ext: string } | null = null;
  if (rawImage) {
    decodedImage = decodeImageDataUrl(rawImage);
    if (!decodedImage) return json({ error: "invalid_image" }, 400);
    if (decodedImage.bytes.length > MAX_IMAGE_BYTES) return json({ error: "image_too_large" }, 400);
  }
  // Optional fingerprint of the attached photo, from the browser (lib/perceptual-hash.ts). Purely
  // an optimization: a missing or malformed value never fails the request, it just means the
  // cheap exact-photo shortcut below is skipped.
  const rawImagePhash = typeof body.image_phash === "string" ? body.image_phash.trim().toLowerCase() : null;
  const customerImagePhash = rawImagePhash && PHASH_RE.test(rawImagePhash) ? rawImagePhash : null;

  const supabase = createClient(SUPABASE_URL!, SERVICE_ROLE_KEY!);

  try {
    if (!GROQ_API_KEY) return json({ error: "Service unavailable" }, 500);
    if (!public_key || typeof public_key !== "string") return json({ error: "Missing public_key" }, 400);

    const { data: business, error: bizErr } = await supabase
      .from("businesses")
      .select("id, name, ai_tone, ai_instructions, working_hours")
      .eq("public_key", public_key)
      .maybeSingle();

    if (bizErr) {
      await logDiagnostic(supabase, `Business lookup failed: ${bizErr.message}`);
      return json({ error: "Service unavailable" }, 500);
    }
    if (!business) return json({ error: "Business not found" }, 404);

    // ---- history: requires conversation + matching customer_ref ---------------------
    if (action === "history") {
      if (!conversation_id || !customer_ref) return json({ messages: [] });
      const { data: convo } = await supabase
        .from("customer_conversations")
        .select("id")
        .eq("id", conversation_id)
        .eq("business_id", business.id)
        .eq("customer_ref", customer_ref)
        .maybeSingle();
      if (!convo) return json({ error: "conversation_not_found", messages: [] }, 404);
      const { data: messages } = await supabase
        .from("customer_messages")
        .select("id, sender, content, image_url, created_at")
        .eq("conversation_id", conversation_id)
        .order("created_at", { ascending: true });
      return json({ messages: messages ?? [] });
    }

    if (!message && !decodedImage) return json({ error: "Missing message" }, 400);
    if (message.length > MAX_MESSAGE_CHARS) return json({ error: "message_too_long" }, 400);

    // ---- test mode: signed-in member of THIS business only ----------------------------
    // Photos aren't supported in the owner's "test your AI" panel yet - text only.
    if (action === "test") {
      if (!message) return json({ error: "Missing message" }, 400);
      const uid = await callerUserId(supabase, req);
      if (!uid) return json({ error: "Not authenticated" }, 401);

      const { data: member } = await supabase
        .from("business_members")
        .select("id")
        .eq("business_id", business.id)
        .eq("user_id", uid)
        .eq("status", "active")
        .maybeSingle();
      if (!member) return json({ error: "Not authorized" }, 403);

      if (!(await allow(supabase, `test:${uid}`, LIMIT_TEST_PER_USER))) return json({ error: "rate_limited" }, 429);

      const cleanHistory = (Array.isArray(testHistory) ? testHistory : [])
        .slice(-MAX_TEST_HISTORY)
        .filter((m: any) => m && (m.sender === "customer" || m.sender === "ai" || m.sender === "owner") && typeof m.content === "string")
        .map((m: any) => ({
          role: m.sender === "customer" ? "user" : "assistant",
          content: String(m.content).slice(0, MAX_HISTORY_CONTENT_CHARS),
        }));

      const { data: knowledge } = await supabase
        .from("knowledge_items")
        .select("type, title, content, price, currency, image_url, image_phash")
        .eq("business_id", business.id)
        .eq("is_active", true);
      const { data: paymentMethods } = await supabase
        .from("payment_methods")
        .select("method_type, label, link, bank_name, account_name, account_number")
        .eq("business_id", business.id)
        .eq("is_active", true);

      const chatMessages: ChatMessage[] = [
        { role: "system", content: buildSystemPrompt(business, knowledge || [], paymentMethods || []) },
        ...cleanHistory,
        { role: "user", content: message },
      ];

      const groqRes = await callGroq(chatMessages);
      if (!groqRes.ok) {
        await logDiagnostic(supabase, `[test] Groq status ${groqRes.status}`, "groq_call");
        return json({ error: "AI provider error" }, 502);
      }
      const groqData = await groqRes.json();
      let reply: string = groqData?.choices?.[0]?.message?.content ?? "Sorry, I couldn't process that right now.";

      const needsHuman = reply.includes("NEEDS_HUMAN");
      reply = reply.replace("NEEDS_HUMAN", "").trim();

      const allowedImages = new Set((knowledge || []).map((k) => k.image_url).filter(Boolean) as string[]);
      let imageUrl = parseTag(reply, "IMAGE");
      if (imageUrl) reply = reply.replace(/\[IMAGE:[^\]]+\]/, "").trim();
      if (imageUrl && !allowedImages.has(imageUrl)) imageUrl = null;

      const orderDetails = parseOrderTag(reply);
      if (orderDetails) reply = reply.replace(/\[ORDER:[^\]]+\]/, "").trim();

      return json({ reply, image_url: imageUrl, needs_human: needsHuman, would_create_order: Boolean(orderDetails) });
    }

    // ---- public customer chat --------------------------------------------------------
    if (!customer_ref || typeof customer_ref !== "string" || customer_ref.length > 100) {
      return json({ error: "Missing required fields: customer_ref, message" }, 400);
    }

    const ip = clientIp(req);
    if (!(await allow(supabase, `msg:${business.id}:${ip}`, LIMIT_MESSAGES_PER_IP))) {
      return json({ error: "rate_limited" }, 429);
    }

    let convoId: string;
    let isNewConversation = false;

    if (conversation_id) {
      // Must belong to this business AND this customer - never trust the id alone.
      const { data: existing } = await supabase
        .from("customer_conversations")
        .select("id")
        .eq("id", conversation_id)
        .eq("business_id", business.id)
        .eq("customer_ref", customer_ref)
        .maybeSingle();
      if (!existing) return json({ error: "conversation_not_found" }, 404);
      convoId = existing.id;
    } else {
      if (
        !(await allow(supabase, `newconv:${business.id}:${ip}`, LIMIT_NEW_CONVOS_PER_IP)) ||
        !(await allow(supabase, `newconv:${business.id}`, LIMIT_NEW_CONVOS_PER_BUSINESS))
      ) {
        return json({ error: "rate_limited" }, 429);
      }
      const { data: convo, error: convoErr } = await supabase
        .from("customer_conversations")
        .insert({ business_id: business.id, customer_ref })
        .select("id")
        .single();
      if (convoErr) throw convoErr;
      convoId = convo.id;
      isNewConversation = true;
    }

    // A photo costs more (a bigger, slower model) than a text message, so it gets its own,
    // tighter, per-business limit on top of the message limit already checked above.
    if (decodedImage && !(await allow(supabase, `img:${business.id}`, LIMIT_IMAGES_PER_BUSINESS))) {
      return json({ error: "rate_limited" }, 429);
    }

    let customerImageUrl: string | null = null;
    if (decodedImage) {
      const uploadPath = `${business.id}/${crypto.randomUUID()}.${decodedImage.ext}`;
      const { error: uploadErr } = await supabase.storage
        .from("customer-uploads")
        .upload(uploadPath, decodedImage.bytes, { contentType: decodedImage.mime, upsert: false });
      if (uploadErr) {
        // Not fatal: the AI still sees the photo below (sent to Groq directly as the data URL),
        // it just won't be saved for the owner to see again later in the inbox.
        await logDiagnostic(supabase, `Customer image upload failed: ${uploadErr.message}`, "image_upload");
      } else {
        customerImageUrl = supabase.storage.from("customer-uploads").getPublicUrl(uploadPath).data.publicUrl;
      }
      // A photo with no caption still needs some text: for the gap-question log below, for
      // notifyOwner's preview, and so the customer's own bubble isn't stored empty.
      if (!message) message = "(sent a photo)";
    }

    const { data: customerMsgRow } = await supabase
      .from("customer_messages")
      .insert({
        conversation_id: convoId,
        business_id: business.id,
        sender: "customer",
        content: message,
        image_url: customerImageUrl,
      })
      .select("id")
      .single();

    const { data: knowledge } = await supabase
      .from("knowledge_items")
      .select("type, title, content, price, currency, image_url, image_phash")
      .eq("business_id", business.id)
      .eq("is_active", true);

    const { data: paymentMethods } = await supabase
      .from("payment_methods")
      .select("method_type, label, link, bank_name, account_name, account_number")
      .eq("business_id", business.id)
      .eq("is_active", true);

    const { data: history } = await supabase
      .from("customer_messages")
      .select("sender, content")
      .eq("conversation_id", convoId)
      .order("created_at", { ascending: true })
      .limit(20);

    // ---- photo matching: three tiers, cheapest and most certain first ----------------
    // Tier 1: an exact (or near-exact) perceptual-hash match against a product's own photo -
    // the customer forwarded/screenshotted a picture we already have. No AI vision call needed
    // at all: the match is certain, so we tell the text model the confirmed answer directly.
    // Tier 2: no hash match, but the business has few enough product photos (<= 2) that they can
    // all be attached alongside the customer's photo for a real visual comparison.
    // Tier 3: fall back to Phase 1's behavior - the vision model looks at the customer's photo
    // alone and matches it to the text list of products.
    let photoContext: PhotoContext = null;
    let referencePhotos: { title: string; price: number | null; currency: string; image_url: string }[] = [];

    if (decodedImage) {
      if (customerImagePhash) {
        let best: { item: KnowledgeRow; distance: number } | null = null;
        for (const item of knowledge || []) {
          if (item.type !== "product" || !item.image_phash) continue;
          const distance = hammingDistanceHex(customerImagePhash, item.image_phash);
          if (!best || distance < best.distance) best = { item, distance };
        }
        if (best && best.distance <= DHASH_MATCH_THRESHOLD) {
          photoContext = {
            confirmedMatch: { title: best.item.title, price: best.item.price, currency: best.item.currency },
          };
        }
      }

      if (!photoContext) {
        const productsWithPhotos = (knowledge || []).filter(
          (k): k is KnowledgeRow & { image_url: string } => k.type === "product" && Boolean(k.image_url)
        );
        if (productsWithPhotos.length >= 1 && productsWithPhotos.length <= MAX_REFERENCE_PHOTOS) {
          referencePhotos = productsWithPhotos;
          photoContext = { referenceCount: referencePhotos.length };
        } else {
          photoContext = {}; // Tier 3: photo present, no confirmed match, no reference photos
        }
      }
    }

    const chatMessages: ChatMessage[] = [
      { role: "system", content: buildSystemPrompt(business, knowledge || [], paymentMethods || [], photoContext) },
      ...(history || []).map((m: { sender: string; content: string }) => ({
        role: m.sender === "customer" ? "user" : "assistant",
        content: m.content,
      })),
    ];

    // Swap the newest message (the one we just inserted) for a vision-format message so the
    // model actually receives the image bytes - only the LATEST photo in a conversation is ever
    // shown to the model; earlier photos remain visible to the owner but not re-analyzed. Skipped
    // entirely on a confirmed hash match: the text model already has the answer, no need to spend
    // on vision or risk it "looking" and second-guessing a certain result.
    const usingVision = decodedImage && !photoContext?.confirmedMatch;
    if (usingVision && chatMessages.length > 1) {
      const parts: ChatContentPart[] = [
        { type: "text", text: message },
        { type: "image_url", image_url: { url: rawImage! } },
      ];
      for (const ref of referencePhotos) {
        parts.push({ type: "text", text: `Reference photo - ${ref.title} (${ref.currency} ${ref.price ?? "price not set"}):` });
        parts.push({ type: "image_url", image_url: { url: ref.image_url } });
      }
      chatMessages[chatMessages.length - 1] = { role: "user", content: parts };
    }

    const groqRes = await callGroq(chatMessages, usingVision ? VISION_MODEL : TEXT_MODEL);
    if (!groqRes.ok) {
      await logDiagnostic(supabase, `Groq status ${groqRes.status}`, "groq_call");
      return json({ error: "AI provider error" }, 502);
    }
    const groqData = await groqRes.json();
    let reply: string = groqData?.choices?.[0]?.message?.content ?? "Sorry, I couldn't process that right now.";

    const needsHuman = reply.includes("NEEDS_HUMAN");
    reply = reply.replace("NEEDS_HUMAN", "").trim();

    // Only ever show an image that is one of THIS business's own product photos.
    const allowedImages = new Set((knowledge || []).map((k) => k.image_url).filter(Boolean) as string[]);
    let imageUrl = parseTag(reply, "IMAGE");
    if (imageUrl) reply = reply.replace(/\[IMAGE:[^\]]+\]/, "").trim();
    if (imageUrl && !allowedImages.has(imageUrl)) imageUrl = null;

    const orderDetails = parseOrderTag(reply);
    if (orderDetails) reply = reply.replace(/\[ORDER:[^\]]+\]/, "").trim();

    // Create the order BEFORE storing the AI's message, so its id is known and a status-page
    // link can be appended to the very message the customer sees - never a link the model
    // invented itself (see the system prompt: it's told never to fabricate one).
    if (orderDetails) {
      const { data: orderRow, error: orderErr } = await supabase
        .from("orders")
        .insert({
          business_id: business.id,
          conversation_id: convoId,
          customer_ref,
          items: (orderDetails.item || "Not specified").slice(0, 300),
          delivery_details: orderDetails.delivery ? orderDetails.delivery.slice(0, 300) : null,
        })
        .select("id")
        .single();

      if (orderErr) {
        await logDiagnostic(supabase, `Order insert failed: ${orderErr.message}`, "order_create");
      } else if (orderRow && SITE_URL) {
        reply = `${reply}\n\nYou can check your order status anytime here: ${SITE_URL}/order/${orderRow.id}`;
      } else if (orderRow && !SITE_URL) {
        // SITE_URL isn't configured as a function secret: the order is still created, the
        // customer just isn't given a self-serve status link for it this time.
        await logDiagnostic(supabase, "SITE_URL secret not set: skipped order status link", "order_create");
      }
    }

    const { data: aiMsgRow } = await supabase
      .from("customer_messages")
      .insert({ conversation_id: convoId, business_id: business.id, sender: "ai", content: reply, image_url: imageUrl })
      .select("id")
      .single();

    if (needsHuman) {
      await supabase.from("customer_conversations").update({ status: "handed_off" }).eq("id", convoId);

      const gapQuestion = message.slice(0, 300);
      const { data: existingGap } = await supabase
        .from("knowledge_gaps")
        .select("id, occurrences")
        .eq("business_id", business.id)
        .eq("question", gapQuestion)
        .maybeSingle();

      if (existingGap) {
        await supabase.from("knowledge_gaps").update({ occurrences: existingGap.occurrences + 1 }).eq("id", existingGap.id);
      } else {
        await supabase.from("knowledge_gaps").insert({ business_id: business.id, question: gapQuestion });
      }

      await notifyOwner(supabase, business.id, business.name, message, convoId);
    }

    const periodMonth = new Date().toISOString().slice(0, 7) + "-01";
    await supabase.rpc("increment_usage", {
      p_business_id: business.id,
      p_period_month: periodMonth,
      p_messages: 2,
      p_new_conversation: isNewConversation,
    });

    return json({
      conversation_id: convoId,
      reply,
      image_url: imageUrl,
      needs_human: needsHuman,
      customer_message_id: customerMsgRow?.id ?? null,
      ai_message_id: aiMsgRow?.id ?? null,
    });
  } catch (err) {
    await logDiagnostic(supabase, `Uncaught error: ${err instanceof Error ? err.message : String(err)}`, "uncaught");
    return json({ error: "Internal error" }, 500);
  }
});
