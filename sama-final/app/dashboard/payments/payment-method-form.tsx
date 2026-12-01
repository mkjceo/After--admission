"use client";

import { useState } from "react";
import { addPaymentMethod } from "@/lib/actions";
import SubmitButton from "@/components/submit-button";
import { useSuccessReset } from "@/components/use-success-reset";

type MethodType = "paystack_link" | "flutterwave_link" | "bank_transfer";

// Shared limits (database and server enforce the same numbers).
const MAX_LABEL = 80;
const MAX_LINK = 500;
const MAX_BANK_NAME = 100;
const MAX_ACCOUNT_NAME = 120;
const ACCOUNT_NUMBER_LENGTH = 10;

// The fields live in a child that remounts on resetKey: a successful add clears every field.
// A failed add does not remount it, and the inputs are controlled, so nothing the owner typed
// is lost when the server sends back an error.
function PaymentFields({
  businessId,
  methodType,
  onMethodTypeChange,
}: {
  businessId: string;
  methodType: MethodType;
  onMethodTypeChange: (type: MethodType) => void;
}) {
  const [label, setLabel] = useState("");
  const [link, setLink] = useState("");
  const [bankName, setBankName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    let problem: string | null = null;
    if (methodType === "bank_transfer") {
      if (!bankName.trim()) problem = "Add the bank name.";
      else if (!accountName.trim()) problem = "Add the account name.";
      else if (!new RegExp(`^\\d{${ACCOUNT_NUMBER_LENGTH}}$`).test(accountNumber)) {
        problem = `Account number must be exactly ${ACCOUNT_NUMBER_LENGTH} digits.`;
      }
    }
    if (problem) {
      e.preventDefault();
      setClientError(problem);
      return;
    }
    setClientError(null);
  }

  return (
    <form action={addPaymentMethod} onSubmit={handleSubmit} className="card mb-8 space-y-4 p-5 md:p-6">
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
          onChange={(e) => onMethodTypeChange(e.target.value as MethodType)}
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
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={MAX_LABEL}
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
            value={link}
            onChange={(e) => setLink(e.target.value)}
            maxLength={MAX_LINK}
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
            <input
              className="field-input min-h-[44px]"
              id="bank_name"
              name="bank_name"
              value={bankName}
              onChange={(e) => setBankName(e.target.value)}
              maxLength={MAX_BANK_NAME}
              required
            />
          </div>
          <div>
            <label className="field-label" htmlFor="account_name">
              Account name
            </label>
            <input
              className="field-input min-h-[44px]"
              id="account_name"
              name="account_name"
              value={accountName}
              onChange={(e) => setAccountName(e.target.value)}
              maxLength={MAX_ACCOUNT_NAME}
              required
            />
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
              value={accountNumber}
              // Digits only, exactly 10: anything else (spaces, dashes from a paste) is dropped as typed.
              onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, "").slice(0, ACCOUNT_NUMBER_LENGTH))}
              maxLength={ACCOUNT_NUMBER_LENGTH}
              pattern={`\\d{${ACCOUNT_NUMBER_LENGTH}}`}
              title={`${ACCOUNT_NUMBER_LENGTH} digits`}
              aria-describedby="account_number_help"
              required
            />
            <p id="account_number_help" className="mt-1.5 text-xs text-ink-muted">
              {ACCOUNT_NUMBER_LENGTH} digits, numbers only.
            </p>
          </div>
        </>
      )}

      {clientError && (
        <p role="alert" className="text-xs text-gold">
          {clientError}
        </p>
      )}

      <SubmitButton pendingText="Adding..." className="btn-primary w-full sm:w-auto">
        Add payment method
      </SubmitButton>
    </form>
  );
}

export default function PaymentMethodForm({ businessId }: { businessId: string }) {
  // The Type selection lives outside the keyed fields so it survives a successful add.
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
      <PaymentFields key={resetKey} businessId={businessId} methodType={methodType} onMethodTypeChange={setMethodType} />
    </>
  );
}
