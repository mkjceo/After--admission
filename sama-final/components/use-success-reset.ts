"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { flashMessage } from "@/lib/messages";

// Form-style server actions finish with redirect(".../page?success=some_code"). This hook
// turns that into two things a form needs:
//   resetKey - changes on every successful submit; put it on the form (or on the component
//              that owns the form's field state) as `key` to clear every field, including an
//              uploaded image.
//   notice   - the success message, shown by the form itself. It comes only from
//              flashMessage(): a code the app does not know gives no message, so a crafted
//              link can never put its own text on the screen.
// It then strips ?success from the URL. That is what makes it work for *repeated* adds:
// without it, the second add redirects to the identical URL, nothing changes, and the form
// would keep the previous entry's values.
export function useSuccessReset() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const success = searchParams.get("success");

  const [resetKey, setResetKey] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!success) return;
    setResetKey((k) => k + 1);
    setNotice(flashMessage("success", success));
    router.replace(pathname, { scroll: false });
  }, [success, pathname, router]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(t);
  }, [notice]);

  return { resetKey, notice };
}
