"use client";

import { useState } from "react";
import Link from "next/link";
import { updateBusinessCustomization } from "@/lib/actions";
import SubmitButton from "@/components/submit-button";
import CharCounter from "@/components/char-counter";
import ImageUploadField from "./image-upload-field";

const DEFAULT_COLOR = "#14213D";
// Shared limits (database and server enforce the same numbers).
const MAX_LOCATION = 200;
const MAX_WORKING_HOURS = 200;

export default function CustomizationForm({
  businessId,
  userId,
  avatarUrl,
  wallpaperUrl,
  wallpaperEnabled,
  themeColor,
  location,
  workingHours,
}: {
  businessId: string;
  userId: string;
  avatarUrl: string | null;
  wallpaperUrl: string | null;
  wallpaperEnabled: boolean;
  themeColor: string | null;
  location: string | null;
  workingHours: string | null;
}) {
  const [color, setColor] = useState(themeColor || DEFAULT_COLOR);
  // Controlled (not defaultValue) so that what the owner typed is kept if the server sends
  // back an error instead of saving.
  const [locationValue, setLocationValue] = useState(location ?? "");
  const [hoursValue, setHoursValue] = useState(workingHours ?? "");
  // Per-field upload flags so Save stays disabled while *any* image is still uploading.
  const [uploading, setUploading] = useState<Record<string, boolean>>({});
  const anyUploading = Object.values(uploading).some(Boolean);
  const setFieldUploading = (field: string) => (busy: boolean) =>
    setUploading((prev) => (prev[field] === busy ? prev : { ...prev, [field]: busy }));

  return (
    <form action={updateBusinessCustomization} className="card mb-8 space-y-5 p-5 md:p-6">
      <input type="hidden" name="business_id" value={businessId} />

      <ImageUploadField
        name="avatar_url"
        label="Profile picture"
        helpText="Shown as your AI's avatar in the chat header and profile panel."
        defaultValue={avatarUrl}
        userId={userId}
        assetKind="avatar"
        onUploadingChange={setFieldUploading("avatar")}
      />

      {/* On plans without wallpaper the field is not rendered at all (no hidden input either),
          so saving leaves the stored wallpaper untouched. */}
      {wallpaperEnabled ? (
        <ImageUploadField
          name="widget_wallpaper_url"
          label="Chat wallpaper"
          helpText="Background image for the chat itself, like a WhatsApp wallpaper."
          defaultValue={wallpaperUrl}
          userId={userId}
          assetKind="wallpaper"
          onUploadingChange={setFieldUploading("wallpaper")}
        />
      ) : (
        <div className="rounded-sm border border-dashed border-line p-4">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <span className="field-label mb-0">Chat wallpaper</span>
            <span className="rounded-sm bg-gold-dim px-1.5 py-0.5 font-mono text-[10px] text-gold">Growth plan+</span>
          </div>
          <p className="text-xs text-ink-muted">
            Custom wallpaper is available on Growth and Business plans.{" "}
            <Link href="/dashboard/billing" className="underline underline-offset-2">
              Upgrade to unlock
            </Link>
            .
          </p>
        </div>
      )}

      <div>
        <label className="field-label" htmlFor="widget_theme_color">
          Chat color
        </label>
        <div className="flex items-center gap-3">
          <input
            type="color"
            id="widget_theme_color"
            name="widget_theme_color"
            value={color}
            onChange={(e) => setColor(e.target.value)}
            className="h-11 w-14 cursor-pointer rounded-sm border border-line"
          />
          <span className="font-mono text-sm text-ink-muted">{color}</span>
        </div>
      </div>

      <div>
        <label className="field-label" htmlFor="location">
          Location
        </label>
        <input
          className="field-input min-h-[44px]"
          id="location"
          name="location"
          placeholder="e.g. Lekki, Lagos"
          value={locationValue}
          onChange={(e) => setLocationValue(e.target.value)}
          maxLength={MAX_LOCATION}
        />
        <p className="mt-1.5 text-xs text-ink-muted">Shown on your AI's profile panel.</p>
      </div>

      <div>
        <label className="field-label" htmlFor="working_hours">
          Working hours
        </label>
        <input
          className="field-input min-h-[44px]"
          id="working_hours"
          name="working_hours"
          placeholder="e.g. Mon-Sat, 9am - 7pm WAT"
          value={hoursValue}
          onChange={(e) => setHoursValue(e.target.value)}
          maxLength={MAX_WORKING_HOURS}
        />
        <CharCounter length={hoursValue.length} max={MAX_WORKING_HOURS} className="mt-1" />
        <p className="mt-1.5 text-xs text-ink-muted">
          Your AI checks the real current time against this and lets customers know if you're
          currently open or closed, and when to expect a reply.
        </p>
      </div>

      <SubmitButton pendingText="Saving..." className="btn-primary w-full sm:w-auto" disabled={anyUploading}>
        {anyUploading ? "Wait for the image to finish..." : "Save"}
      </SubmitButton>
    </form>
  );
}
