"use client";

import { useState } from "react";
import type { BusinessLink } from "@/lib/types";
import { addBusinessLink, deleteBusinessLink } from "@/lib/actions";
import { normalizeUrl } from "@/lib/validation";
import { useAction } from "@/components/use-action";
import ActionError from "@/components/action-error";
import CharCounter from "@/components/char-counter";
import ConfirmDeleteButton from "@/components/confirm-delete-button";

// Shared limits (database and server enforce the same numbers).
const MAX_LABEL = 60;
const MAX_DESCRIPTION = 200;
const MAX_URL = 500;

function LinkRow({ link }: { link: BusinessLink }) {
  const { run, isPending, error } = useAction();

  return (
    <li className="rounded-sm bg-paper px-3.5 py-1.5 text-sm">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium text-ink">{link.label}</p>
          <p className="truncate text-xs text-ink-muted">{link.url}</p>
        </div>
        {/* Two steps: Remove turns into "Remove? Yes / Cancel". */}
        <div className="flex shrink-0 items-center">
          <ConfirmDeleteButton
            itemName={link.label}
            label="Remove"
            prompt="Remove?"
            pendingLabel="Removing..."
            pending={isPending}
            onConfirm={() => run(() => deleteBusinessLink(link.id))}
            triggerClassName="min-h-[44px] shrink-0 px-2 text-xs text-ink-muted underline underline-offset-2 hover:text-ink disabled:opacity-50"
          />
        </div>
      </div>
      <ActionError message={error} className="pb-1.5" />
    </li>
  );
}

export default function LinksManager({ businessId, links }: { businessId: string; links: BusinessLink[] }) {
  const { run, isPending, error: serverError, clearError } = useAction();
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    clearError();

    if (!label.trim()) {
      setFieldError("Add a label, e.g. Instagram.");
      return;
    }
    if (label.trim().length > MAX_LABEL) {
      setFieldError(`Label must be ${MAX_LABEL} characters or fewer.`);
      return;
    }
    // Same normalisation the server uses, so a bad link is caught here instantly.
    const normalized = normalizeUrl(url);
    if (!normalized) {
      setFieldError("Add a valid link, e.g. https://instagram.com/yourshop");
      return;
    }
    // normalizeUrl may add "https://", so check the length of what will actually be saved.
    if (normalized.length > MAX_URL) {
      setFieldError(`The link must be ${MAX_URL} characters or fewer.`);
      return;
    }
    if (description.trim().length > MAX_DESCRIPTION) {
      setFieldError(`Description must be ${MAX_DESCRIPTION} characters or fewer.`);
      return;
    }
    setFieldError(null);

    const formData = new FormData();
    formData.set("business_id", businessId);
    formData.set("label", label.trim());
    formData.set("url", normalized);
    formData.set("description", description.trim());

    // Fields are cleared only when the server accepted the link; on failure the user's
    // input stays put and the server's message shows below.
    run(
      () => addBusinessLink(formData),
      () => {
        setLabel("");
        setUrl("");
        setDescription("");
      }
    );
  }

  const message = fieldError ?? serverError;

  return (
    <div className="card p-5 md:p-6">
      <span className="mb-1 block text-xs uppercase tracking-widest text-ink-muted">Profile links</span>
      <p className="mb-4 text-sm text-ink-muted">
        Shown on your AI's profile panel — your website, Instagram, product catalog, anything a
        customer might want to see.
      </p>

      {links.length > 0 && (
        <ul className="mb-5 space-y-2">
          {links.map((l) => (
            <LinkRow key={l.id} link={l} />
          ))}
        </ul>
      )}

      <form className="space-y-3" onSubmit={handleSubmit} noValidate>
        <div className="grid gap-3 sm:grid-cols-2">
          <input
            className="field-input min-h-[44px]"
            placeholder="Label, e.g. Instagram"
            aria-label="Link label"
            value={label}
            maxLength={MAX_LABEL}
            onChange={(e) => setLabel(e.target.value)}
          />
          <input
            className="field-input min-h-[44px]"
            placeholder="https://..."
            aria-label="Link address"
            type="text"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={url}
            maxLength={MAX_URL}
            onChange={(e) => setUrl(e.target.value)}
          />
        </div>
        <input
          className="field-input min-h-[44px]"
          placeholder="Short description (optional)"
          aria-label="Link description"
          value={description}
          maxLength={MAX_DESCRIPTION}
          onChange={(e) => setDescription(e.target.value)}
        />
        <CharCounter length={description.length} max={MAX_DESCRIPTION} className="-mt-1.5" />
        <ActionError message={message} />
        <button type="submit" disabled={isPending} className="btn-secondary min-h-[44px] w-full sm:w-auto">
          {isPending ? "Adding..." : "Add link"}
        </button>
      </form>
    </div>
  );
}
