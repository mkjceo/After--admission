"use client";

import { useState } from "react";
import { addKnowledgeItem } from "@/lib/actions";
import SubmitButton from "@/components/submit-button";
import CharCounter from "@/components/char-counter";
import { useSuccessReset } from "@/components/use-success-reset";
import ImageUploadField from "../settings/image-upload-field";

// Keep in sync with MAX_STOCK in lib/actions.ts.
const MAX_STOCK = 1000000;
// Shared limits (database and server enforce the same numbers).
const MAX_TITLE = 120;
const MAX_DETAILS = 2000;
const MAX_PRICE = 100000000000;

// The fields live in a child that remounts on resetKey: a successful add clears every field and
// the uploaded photo. A failed add does not remount it, and the inputs are controlled, so
// nothing the owner typed is lost when the server sends back an error.
function KnowledgeFields({
  businessId,
  userId,
  type,
  onTypeChange,
}: {
  businessId: string;
  userId: string;
  type: string;
  onTypeChange: (type: string) => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);

  const isProduct = type === "product";

  // Same rules the server applies, so the owner hears about a problem here, instantly, and
  // keeps everything they typed. (The server still checks again.)
  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    const problem = validate();
    if (problem) {
      e.preventDefault();
      setClientError(problem);
      return;
    }
    setClientError(null);
  }

  function validate(): string | null {
    if (!title.trim()) return "Add a title.";
    if (title.trim().length > MAX_TITLE) return `Title must be ${MAX_TITLE} characters or fewer.`;
    if (!content.trim()) return "Add the details your AI should know.";
    if (content.trim().length > MAX_DETAILS) return `Details must be ${MAX_DETAILS} characters or fewer.`;
    if (isProduct && price.trim() !== "") {
      const value = Number(price);
      if (!Number.isFinite(value) || value < 0 || value > MAX_PRICE) {
        return `Price must be between 0 and ${MAX_PRICE.toLocaleString("en-US")}.`;
      }
    }
    if (isProduct && stock.trim() !== "") {
      if (!/^\d+$/.test(stock.trim()) || Number(stock) > MAX_STOCK) {
        return `Stock must be a whole number from 0 to ${MAX_STOCK.toLocaleString("en-US")}, or left blank.`;
      }
    }
    return null;
  }

  return (
    <form action={addKnowledgeItem} onSubmit={handleSubmit} className="card mb-8 space-y-4 p-5 md:p-6">
      <input type="hidden" name="business_id" value={businessId} />
      <div>
        <label className="field-label" htmlFor="type">
          Type
        </label>
        <select
          className="field-input min-h-[44px]"
          id="type"
          name="type"
          value={type}
          onChange={(e) => onTypeChange(e.target.value)}
        >
          <option value="product">Product or service</option>
          <option value="faq">FAQ</option>
          <option value="policy">Policy</option>
        </select>
      </div>
      <div>
        <label className="field-label" htmlFor="title">
          Title
        </label>
        <input
          className="field-input min-h-[44px]"
          id="title"
          name="title"
          placeholder="e.g. Ankara jumpsuit, Delivery time, Return policy"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={MAX_TITLE}
          required
        />
      </div>
      <div>
        <label className="field-label" htmlFor="content">
          Details
        </label>
        <textarea
          className="field-input"
          id="content"
          name="content"
          rows={3}
          placeholder="What should the AI say about this?"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          maxLength={MAX_DETAILS}
          required
        />
        <CharCounter length={content.length} max={MAX_DETAILS} className="mt-1" />
      </div>

      {/* Only products have a price. FAQs and policies do not send one (the server ignores it too). */}
      {isProduct && (
        <div>
          <label className="field-label" htmlFor="price">
            Price (leave blank if not applicable)
          </label>
          <input
            className="field-input min-h-[44px]"
            id="price"
            name="price"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            max={MAX_PRICE}
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />
        </div>
      )}

      {isProduct && (
        <div>
          <label className="field-label" htmlFor="stock_quantity">
            Stock on hand (optional)
          </label>
          <input
            className="field-input min-h-[44px]"
            id="stock_quantity"
            name="stock_quantity"
            type="number"
            inputMode="numeric"
            step="1"
            min="0"
            max={MAX_STOCK}
            value={stock}
            onChange={(e) => setStock(e.target.value)}
          />
          <p className="mt-1.5 text-xs text-ink-muted">
            Leave blank if you don&apos;t want the AI to track stock for this item.
          </p>
        </div>
      )}

      {isProduct && (
        <ImageUploadField
          name="image_url"
          hashName="image_phash"
          label="Product photo"
          helpText="Your AI shows this to a customer who asks what the product looks like, and can recognize it if a customer sends the same photo back."
          userId={userId}
          assetKind="product"
          onUploadingChange={setUploading}
        />
      )}

      {clientError && (
        <p role="alert" className="text-xs text-gold">
          {clientError}
        </p>
      )}

      <SubmitButton pendingText="Adding..." className="btn-primary w-full sm:w-auto" disabled={uploading}>
        {uploading ? "Wait for the photo to finish..." : "Add to AI knowledge"}
      </SubmitButton>
    </form>
  );
}

export default function KnowledgeForm({ businessId, userId }: { businessId: string; userId: string }) {
  // The Type selection lives here, outside the keyed fields, so adding several FAQs in a row
  // doesn't keep flipping back to "Product".
  const [type, setType] = useState("product");
  const { resetKey, notice } = useSuccessReset();

  return (
    <>
      {notice && (
        <p role="status" className="mb-4 rounded-sm border border-teal/30 bg-teal-dim px-3.5 py-2.5 text-sm text-teal">
          {notice}
        </p>
      )}
      <KnowledgeFields key={resetKey} businessId={businessId} userId={userId} type={type} onTypeChange={setType} />
    </>
  );
}
