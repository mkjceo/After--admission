"use client";

import { useEffect, useRef, useState } from "react";
import type { Order } from "@/lib/types";
import { updateOrderStatus } from "@/lib/actions";
import { currency } from "@/lib/plans";
import { customerLabel } from "@/components/customer-label";
import { formatDateTime } from "@/components/time-format";
import { useAction } from "@/components/use-action";
import { useNow } from "@/components/use-now";
import ActionError from "@/components/action-error";

const STATUS_STYLE: Record<string, string> = {
  new: "bg-gold-dim text-gold",
  confirmed: "bg-teal-dim text-teal",
  fulfilled: "bg-line text-ink-muted",
  cancelled: "bg-line text-ink-muted",
};

// Payment is separate from order status: "unpaid" is the ordinary state (customer hasn't paid
// yet, or pays on delivery), so it stays quiet. Only "failed" gets a warmer treatment.
const PAYMENT_STYLE: Record<string, string> = {
  paid: "bg-teal-dim text-teal",
  unpaid: "bg-line text-ink-muted",
  failed: "border border-gold/40 bg-gold-dim text-gold",
};

function PaymentBadge({ order: o }: { order: Order }) {
  const state = o.payment_status === "paid" || o.payment_status === "failed" ? o.payment_status : "unpaid";
  const amount = o.amount_paid !== null && o.amount_paid !== undefined ? Number(o.amount_paid) : NaN;
  // Orders carry no currency column; Paystack payments here are naira.
  const label =
    state === "paid"
      ? Number.isFinite(amount) ? `Paid ${currency(amount)}` : "Paid"
      : state === "failed" ? "Payment failed" : "Unpaid";
  return (
    <span className={`inline-flex min-h-[28px] items-center rounded-sm px-2.5 font-mono text-xs ${PAYMENT_STYLE[state]}`}>
      {label}
    </span>
  );
}

type CopyState = "idle" | "copied" | "failed";

function CopyPaymentLink({ url }: { url: string }) {
  const [state, setState] = useState<CopyState>("idle");
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function flash(next: CopyState, ms: number) {
    window.clearTimeout(timer.current);
    setState(next);
    timer.current = window.setTimeout(() => setState("idle"), ms);
  }

  async function handleCopy() {
    try {
      // Undefined outside a secure context; rejects without permission.
      await navigator.clipboard.writeText(url);
      flash("copied", 2000);
    } catch {
      flash("failed", 8000);
      // The field below only renders once state is "failed"; select it on the next frame.
      window.requestAnimationFrame(() => {
        const input = inputRef.current;
        if (input) {
          input.focus();
          input.select();
          input.setSelectionRange(0, url.length);
        }
      });
    }
  }

  return (
    <div className="mt-2">
      <button type="button" onClick={handleCopy} className="btn-secondary min-h-[44px] w-full sm:w-auto">
        {state === "copied" ? "Copied!" : "Copy payment link"}
      </button>
      <p role="status" aria-live="polite" className="mt-1 text-xs text-ink-muted">
        {state === "copied" && <span className="sr-only">Payment link copied to clipboard</span>}
        {state === "failed" && "Couldn't copy - press and hold the link to copy it"}
      </p>
      {state === "failed" && (
        <input
          ref={inputRef}
          type="text"
          readOnly
          value={url}
          aria-label="Payment link"
          onFocus={(e) => e.currentTarget.select()}
          className="field-input mt-1 font-mono"
        />
      )}
    </div>
  );
}

function OrderRow({ order: o, mounted }: { order: Order; mounted: boolean }) {
  const { run, isPending, error } = useAction();
  // Show the new choice immediately; if the server refuses, snap back to what it has.
  const [status, setStatus] = useState<string>(o.status);

  useEffect(() => {
    setStatus(o.status);
  }, [o.status]);

  useEffect(() => {
    if (error) setStatus(o.status);
  }, [error, o.status]);

  function handleChange(next: string) {
    setStatus(next);
    run(() => updateOrderStatus(o.id, next));
  }

  return (
    <li className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <p className="mb-1 font-mono text-xs text-ink-muted">{customerLabel(o.customer_ref)}</p>
        <p className="break-words font-medium text-ink">{o.items}</p>
        {o.delivery_details && <p className="break-words text-sm text-ink-muted">Delivery: {o.delivery_details}</p>}
        {/* Empty until mounted: the time is shown in the viewer's own timezone. */}
        <p className="mt-1 min-h-[1rem] text-xs text-ink-muted">{mounted ? formatDateTime(o.created_at) : ""}</p>
        {o.paystack_reference && (
          <p className="mt-1 break-all font-mono text-[11px] text-ink-muted">Ref: {o.paystack_reference}</p>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:shrink-0 sm:items-end">
        <PaymentBadge order={o} />
        <label className="sr-only" htmlFor={`status-${o.id}`}>
          Order status for {customerLabel(o.customer_ref)}
        </label>
        <select
          id={`status-${o.id}`}
          disabled={isPending}
          value={status}
          onChange={(e) => handleChange(e.target.value)}
          className={`min-h-[44px] w-full rounded-sm border-0 px-3 font-mono text-xs sm:w-auto ${
            STATUS_STYLE[status] ?? "bg-line text-ink-muted"
          }`}
        >
          <option value="new">New</option>
          <option value="confirmed">Confirmed</option>
          <option value="fulfilled">Fulfilled</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <ActionError message={error} className="mt-2" />
        {o.payment_link && o.payment_status === "unpaid" && <CopyPaymentLink url={o.payment_link} />}
      </div>
    </li>
  );
}

export default function OrdersList({ orders }: { orders: Order[] }) {
  const now = useNow(60_000);

  if (orders.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-line px-6 py-10 text-center text-sm text-ink-muted">
        No orders yet. Once a customer confirms a purchase in chat, it'll show up here.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {orders.map((o) => (
        <OrderRow key={o.id} order={o} mounted={now !== null} />
      ))}
    </ul>
  );
}
