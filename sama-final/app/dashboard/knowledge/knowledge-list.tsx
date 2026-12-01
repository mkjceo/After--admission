"use client";

import { useEffect, useState } from "react";
import type { KnowledgeItem } from "@/lib/types";
import { toggleKnowledgeItem, deleteKnowledgeItem, updateStock } from "@/lib/actions";
import { currency } from "@/lib/plans";
import { useAction } from "@/components/use-action";
import ActionError from "@/components/action-error";
import ConfirmDeleteButton from "@/components/confirm-delete-button";

const TYPE_LABEL: Record<string, string> = {
  product: "Product",
  faq: "FAQ",
  policy: "Policy",
};

type Item = KnowledgeItem & { image_url?: string | null };

// currency() is naira. Only use it for naira; an item priced in something else keeps its code.
function formatPrice(item: Item): string | null {
  if (item.price == null) return null;
  const amount = Number(item.price);
  if (Number.isNaN(amount)) return null;
  const code = (item.currency || "NGN").toUpperCase();
  return code === "NGN" ? currency(amount) : `${code} ${amount.toLocaleString("en-NG")}`;
}

// Stock badge: nothing when not tracked (null); plain when plenty; warm when low; red when out.
function StockBadge({ quantity }: { quantity: number | null }) {
  if (quantity == null) return null;
  if (quantity === 0) {
    return (
      <span className="rounded-sm border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-medium text-red-700">
        Out of stock
      </span>
    );
  }
  if (quantity <= 3) {
    return (
      <span className="rounded-sm bg-gold-dim px-2 py-0.5 text-xs font-medium text-gold">Only {quantity} left</span>
    );
  }
  return <span className="text-xs text-ink-muted">{quantity} in stock</span>;
}

function StockControls({ item }: { item: Item }) {
  const { run, isPending, error, setError } = useAction();
  const [value, setValue] = useState("");
  // The stock we last *know* the server has. -1 is computed from this, not from the prop,
  // because the prop only catches up after the page refreshes: two quick taps would otherwise
  // both send the same stale number. Buttons are disabled while a save is in flight, and the
  // value moves forward the moment the server accepts it.
  const [quantity, setQuantity] = useState<number | null>(item.stock_quantity ?? null);

  useEffect(() => {
    setQuantity(item.stock_quantity ?? null);
  }, [item.stock_quantity]);

  function save(next: number | null, after?: () => void) {
    run(
      () => updateStock(item.id, next),
      () => {
        setQuantity(next);
        after?.();
      }
    );
  }

  function submitExact() {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(Number(trimmed))) {
      setError("Enter a whole number, 0 or more.");
      return;
    }
    save(Number(trimmed), () => setValue(""));
  }

  return (
    <div className="mt-2">
      <div className="flex flex-wrap items-center gap-2">
        {quantity != null && quantity > 0 && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => save(quantity - 1)}
            className="btn-secondary min-h-[44px] px-4 text-xs"
            aria-label="Reduce stock by 1"
          >
            -1
          </button>
        )}
        <input
          className="field-input min-h-[44px] w-24"
          type="number"
          inputMode="numeric"
          step="1"
          min="0"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={quantity == null ? "Track stock" : "Set stock"}
          aria-label={`Set exact stock for ${item.title}`}
          disabled={isPending}
        />
        <button
          type="button"
          disabled={isPending || value.trim() === ""}
          onClick={submitExact}
          className="btn-secondary min-h-[44px] px-4 text-xs"
        >
          Update
        </button>
        {quantity != null && (
          <button
            type="button"
            disabled={isPending}
            onClick={() => save(null)}
            className="btn-secondary min-h-[44px] px-4 text-xs text-ink-muted"
          >
            Unlimited
          </button>
        )}
      </div>
      <ActionError message={error} className="mt-2" />
    </div>
  );
}

function KnowledgeRow({ item }: { item: Item }) {
  const { run, isPending, error } = useAction();
  const price = formatPrice(item);
  const outOfStock = item.type === "product" && item.stock_quantity === 0;

  return (
    <li className={`card flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4${outOfStock ? " opacity-70" : ""}`}>
      <div className="flex min-w-0 gap-3">
        {item.image_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.image_url} alt="" className="h-14 w-14 shrink-0 rounded-sm object-cover" />
        )}
        <div className="min-w-0">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="rounded-sm bg-teal-dim px-2 py-0.5 font-mono text-xs text-teal">
              {TYPE_LABEL[item.type] ?? item.type}
            </span>
            {item.type === "product" && <StockBadge quantity={item.stock_quantity ?? null} />}
            {!item.is_active && <span className="text-xs text-ink-muted">Hidden from AI</span>}
          </div>
          <p className="break-words font-medium text-ink">{item.title}</p>
          <p className="break-words text-sm text-ink-muted">{item.content}</p>
          {price && <p className="mt-1 font-mono text-sm text-ink">{price}</p>}
        </div>
      </div>
      <div className="sm:shrink-0">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={() => run(() => toggleKnowledgeItem(item.id, !item.is_active))}
            className="btn-secondary min-h-[44px] flex-1 px-4 text-xs sm:flex-none"
          >
            {item.is_active ? "Hide" : "Show"}
          </button>
          {/* Two steps: Delete turns into "Delete? Yes / Cancel". */}
          <ConfirmDeleteButton
            itemName={item.title}
            pending={isPending}
            onConfirm={() => run(() => deleteKnowledgeItem(item.id))}
          />
        </div>
        <ActionError message={error} className="mt-2" />
        {item.type === "product" && <StockControls item={item} />}
      </div>
    </li>
  );
}

export default function KnowledgeList({ items }: { items: Item[] }) {
  if (items.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-line px-6 py-10 text-center text-sm text-ink-muted">
        Nothing added yet. Add your first product, FAQ, or policy above so your AI has something to
        work with.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <KnowledgeRow key={item.id} item={item} />
      ))}
    </ul>
  );
}
