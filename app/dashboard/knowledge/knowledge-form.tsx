"use client";

import { useState } from "react";
import { addKnowledgeItem } from "@/lib/actions";
import SubmitButton from "@/components/submit-button";
import { useSuccessReset } from "@/components/use-success-reset";
import ImageUploadField from "../settings/image-upload-field";

// Keep in sync with MAX_STOCK in lib/actions.ts.
const MAX_STOCK = 1000000;

export default function KnowledgeForm({ businessId, userId }: { businessId: string; userId: string }) {
  const [type, setType] = useState("product");
  const [uploading, setUploading] = useState(false);
  // After a successful add, resetKey changes: the <form> remounts, which clears every field
  // and the uploaded product photo. (The Type selection is kept, so adding several FAQs in a
  // row doesn't keep flipping back to "Product".)
  const { resetKey, notice } = useSuccessReset();

  return (
    <>
      {notice && (
        <p role="status" className="mb-4 rounded-sm border border-teal/30 bg-teal-dim px-3.5 py-2.5 text-sm text-teal">
          {notice}
        </p>
      )}
      <form key={resetKey} action={addKnowledgeItem} className="card mb-8 space-y-4 p-5 md:p-6">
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
            onChange={(e) => setType(e.target.value)}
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
            maxLength={120}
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
            maxLength={4000}
            required
          />
        </div>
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
          />
        </div>

        {type === "product" && (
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
            />
            <p className="mt-1.5 text-xs text-ink-muted">
              Leave blank if you don&apos;t want the AI to track stock for this item.
            </p>
          </div>
        )}

        {type === "product" && (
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

        <SubmitButton pendingText="Adding..." className="btn-primary w-full sm:w-auto" disabled={uploading}>
          {uploading ? "Wait for the photo to finish..." : "Add to AI knowledge"}
        </SubmitButton>
      </form>
    </>
  );
}
