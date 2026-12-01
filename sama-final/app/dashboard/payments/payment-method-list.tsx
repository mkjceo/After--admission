"use client";

import type { PaymentMethod } from "@/lib/types";
import { togglePaymentMethod, deletePaymentMethod } from "@/lib/actions";
import { useAction } from "@/components/use-action";
import ActionError from "@/components/action-error";
import ConfirmDeleteButton from "@/components/confirm-delete-button";

const TYPE_LABEL: Record<string, string> = {
  paystack_link: "Paystack link",
  flutterwave_link: "Flutterwave link",
  bank_transfer: "Bank transfer",
};

function MethodRow({ method: m }: { method: PaymentMethod }) {
  const { run, isPending, error } = useAction();

  return (
    // Stacks below sm: text on top (full width, so long links and account details have room),
    // buttons underneath. From sm up they sit side by side.
    <li className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
      <div className="min-w-0">
        <div className="mb-1 flex flex-wrap items-center gap-2">
          <span className="rounded-sm bg-teal-dim px-2 py-0.5 font-mono text-xs text-teal">
            {TYPE_LABEL[m.method_type] ?? m.method_type}
          </span>
          {!m.is_active && <span className="text-xs text-ink-muted">Hidden from AI</span>}
        </div>
        {m.label && <p className="break-words font-medium text-ink">{m.label}</p>}
        {m.method_type === "bank_transfer" ? (
          <p className="break-words text-sm text-ink-muted">
            {m.bank_name} · {m.account_name} · {m.account_number}
          </p>
        ) : (
          <p className="break-all text-sm text-ink-muted">{m.link}</p>
        )}
      </div>
      <div className="sm:shrink-0">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isPending}
            onClick={() => run(() => togglePaymentMethod(m.id, !m.is_active))}
            className="btn-secondary min-h-[44px] flex-1 px-4 text-xs sm:flex-none"
          >
            {m.is_active ? "Hide" : "Show"}
          </button>
          {/* Two steps: Delete turns into "Delete? Yes / Cancel". */}
          <ConfirmDeleteButton
            itemName={m.label || TYPE_LABEL[m.method_type] || "payment method"}
            pending={isPending}
            onConfirm={() => run(() => deletePaymentMethod(m.id))}
          />
        </div>
        <ActionError message={error} className="mt-2" />
      </div>
    </li>
  );
}

export default function PaymentMethodList({ methods }: { methods: PaymentMethod[] }) {
  if (methods.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-line px-6 py-10 text-center text-sm text-ink-muted">
        No payment methods yet. Add one above so your AI can share it when a customer wants to pay.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {methods.map((m) => (
        <MethodRow key={m.id} method={m} />
      ))}
    </ul>
  );
}
