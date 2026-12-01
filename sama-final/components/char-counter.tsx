// Small live "123 / 2000" under a long text field. Turns warm near the limit. The field's own
// maxLength is what actually stops typing; this just shows how much room is left.
export default function CharCounter({ length, max, className = "" }: { length: number; max: number; className?: string }) {
  const nearLimit = length >= max * 0.9;
  return (
    <p
      className={`text-right font-mono text-[11px] ${nearLimit ? "text-gold" : "text-ink-muted"} ${className}`}
      aria-live="off"
    >
      {length} / {max}
    </p>
  );
}
