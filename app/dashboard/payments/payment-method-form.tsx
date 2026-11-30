"use client";

import { useState } from "react";
import { addPaymentMethod } from "@/lib/actions";
import SubmitButton from "@/components/submit-button";
import { useSuccessReset } from "@/components/use-success-reset";

type MethodType = "paystack_link" | "flutterwave_link" | "bank_transfer";

export default function PaymentMethodForm({ businessId }: { businessId: string }) {
  const [methodType, setMethodType] = useState<MethodType>("paystack_link");
  // Same reset-after-success behaviour as the knowledge form (see use-success-reset.ts).
  const { resetKey, notice } = useSuccessReset();

  return (
    <>
      {notice && (
        <p role="status" className="mb-4 rounded-sm border border-teal/30 bg-teal-dim px-3.5 py-2.5 text-sm text-teal">
          {notice}
        </p>
      )}
      <form key={resetKey} action={addPaymentMethod} className="card mb-8 space-y-4 p-5 md:p-6">
        <input type="hidden" name="business_id" value={businessId} />
        <div>
          <label className="field-label" htmlFor="method_type">
            Type
          </label>
          <select
            className="field-input min-h-[44px]"
            id="method_type"
            name="method_type"
            value={methodType}
            onChange={(e) => setMethodType(e.target.value as MethodType)}
          >
            <option value="paystack_link">Paystack payment link</option>
            <option value="flutterwave_link">Flutterwave payment link</option>
            <option value="bank_transfer">Bank transfer details</option>
          </select>
        </div>

        <div>
          <label className="field-label" htmlFor="label">
            Label (optional)
          </label>
          <input
            className="field-input min-h-[44px]"
            id="label"
            name="label"
            placeholder="e.g. Pay by card"
            maxLength={80}
          />
        </div>

        {methodType !== "bank_transfer" ? (
          <div>
            <label className="field-label" htmlFor="link">
              Payment link
            </label>
            <input
              className="field-input min-h-[44px]"
              id="link"
              name="link"
              type="url"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={methodType === "paystack_link" ? "https://paystack.com/pay/..." : "https://flutterwave.com/pay/..."}
              maxLength={500}
              required
            />
            <p className="mt-1.5 text-xs text-ink-muted">
              Create this link on your own {methodType === "paystack_link" ? "Paystack" : "Flutterwave"}{" "}
              dashboard, then paste it here.
            </p>
          </div>
        ) : (
          <>
            <div>
              <label className="field-label" htmlFor="bank_name">
                Bank name
              </label>
              <input className="field-input min-h-[44px]" id="bank_name" name="bank_name" maxLength={80} required />
            </div>
            <div>
              <label className="field-label" htmlFor="account_name">
                Account name
              </label>
              <input className="field-input min-h-[44px]" id="account_name" name="account_name" maxLength={120} required />
            </div>
            <div>
              <label className="field-label" htmlFor="account_number">
                Account number
              </label>
              <input
                className="field-input min-h-[44px]"
                id="account_number"
                name="account_number"
                inputMode="numeric"
                autoComplete="off"
                maxLength={20}
                required
              />
            </div>
          </>
        )}

        <SubmitButton pendingText="Adding..." className="btn-primary w-full sm:w-auto">
          Add payment method
        </SubmitButton>
      </form>
    </>
  );
}
