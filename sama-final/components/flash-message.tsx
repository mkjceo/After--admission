import { flashMessage } from "@/lib/messages";

// Shows a ?error= / ?success= message from the URL. The URL carries only a short code; the
// text comes from flashMessage(), which returns null for any code it does not know - and
// then nothing is shown at all. The raw URL text is never printed.
export default function FlashMessage({
  kind,
  code,
}: {
  kind: "error" | "success";
  // Next can hand a repeated query parameter over as an array; only the first one counts.
  code: string | string[] | null | undefined;
}) {
  const text = flashMessage(kind, Array.isArray(code) ? code[0] : code);
  if (!text) return null;

  if (kind === "success") {
    return (
      <p role="status" className="mb-4 rounded-sm border border-teal/30 bg-teal-dim px-3.5 py-2.5 text-sm text-teal">
        {text}
      </p>
    );
  }
  return (
    <p role="alert" className="mb-4 rounded-sm border border-gold/40 bg-gold-dim px-3.5 py-2.5 text-sm text-ink">
      {text}
    </p>
  );
}
