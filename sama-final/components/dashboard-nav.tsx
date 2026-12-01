"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";

type NavItem = { href: string; label: string };

function isActive(pathname: string, href: string) {
  // "/dashboard" is the parent of every other route, so it only matches exactly.
  if (href === "/dashboard") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function RoleBadge({ role }: { role: "owner" | "staff" }) {
  if (role !== "staff") return null;
  return (
    <span className="inline-block w-fit rounded-sm bg-teal-dim px-2 py-0.5 font-mono text-[10px] text-teal">
      Team member
    </span>
  );
}

type BusinessOption = { id: string; name: string; role: "owner" | "staff" };

function roleLabel(role: "owner" | "staff") {
  return role === "owner" ? "Owner" : "Team member";
}

// Only rendered for people who belong to more than one business. Shows where you are now
// (name + your role there) and a select + button that submits the switchBusiness action.
// useId: the sidebar and the drawer both render one, so their ids must not clash.
function BusinessSwitcher({
  businesses,
  activeBusinessId,
  switchAction,
}: {
  businesses: BusinessOption[];
  activeBusinessId: string;
  switchAction: (formData: FormData) => void | Promise<void>;
}) {
  const selectId = useId();
  const [selected, setSelected] = useState(activeBusinessId);

  useEffect(() => {
    setSelected(activeBusinessId);
  }, [activeBusinessId]);

  if (businesses.length < 2) return null;
  const current = businesses.find((b) => b.id === activeBusinessId);

  return (
    <form action={switchAction} className="mb-4 space-y-2 rounded-sm border border-line bg-paper p-3">
      <label htmlFor={selectId} className="block text-xs font-medium text-ink">
        Switch business
      </label>
      {current && (
        <p className="text-xs text-ink-muted">
          Now in <span className="font-medium text-ink">{current.name}</span> as {roleLabel(current.role).toLowerCase()}.
        </p>
      )}
      <select
        id={selectId}
        name="business_id"
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
        className="field-input min-h-[44px]"
      >
        {businesses.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name} ({roleLabel(b.role)})
          </option>
        ))}
      </select>
      <button
        type="submit"
        disabled={selected === activeBusinessId}
        className="btn-secondary min-h-[44px] w-full text-xs"
      >
        Switch
      </button>
    </form>
  );
}

// The switcher is for people with more than one business; everyone else sees no change.
function showSwitcher(businesses: BusinessOption[], activeBusinessId: string, action: unknown) {
  return businesses.length > 1 && activeBusinessId !== "" && typeof action === "function";
}

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

function NavLinks({
  items,
  pathname,
  mobile,
  label,
  onNavigate,
}: {
  items: NavItem[];
  pathname: string;
  mobile: boolean;
  // The sidebar and the drawer are both in the page, so each nav landmark needs its own name.
  label: string;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label={label} className="flex flex-1 flex-col gap-1">
      {items.map((item) => {
        const active = isActive(pathname, item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={`flex items-center rounded-sm border-l-2 px-3 text-sm text-ink hover:bg-paper ${
              mobile ? "min-h-[44px]" : "py-2"
            } ${active ? "border-gold bg-paper font-medium" : "border-transparent"}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

export default function DashboardNav({
  items,
  businessName,
  role,
  signOutAction,
  businesses = [],
  activeBusinessId = "",
  switchBusinessAction,
}: {
  items: NavItem[];
  businessName: string;
  role: "owner" | "staff";
  signOutAction: (formData: FormData) => void | Promise<void>;
  // Every business this person belongs to. The switcher shows only when there is more than one.
  businesses?: BusinessOption[];
  activeBusinessId?: string;
  switchBusinessAction?: (formData: FormData) => void | Promise<void>;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const drawerRef = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  // Close the drawer whenever the route changes (covers back/forward and programmatic
  // navigation; tapping a link also closes it immediately, see onNavigate below).
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // While the drawer is open: lock background scroll (page and body), keep Tab inside the
  // drawer, close on Escape, and move focus in; on close, hand focus back to the hamburger.
  useEffect(() => {
    if (!open) {
      if (wasOpen.current) menuButtonRef.current?.focus();
      wasOpen.current = false;
      return;
    }
    wasOpen.current = true;
    closeButtonRef.current?.focus();

    const html = document.documentElement;
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = html.style.overflow;
    document.body.style.overflow = "hidden";
    html.style.overflow = "hidden";

    const focusable = () =>
      Array.from(drawerRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(
        (el) => el.getClientRects().length > 0
      );

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        setOpen(false);
        return;
      }
      if (e.key !== "Tab") return;
      const els = focusable();
      if (els.length === 0) {
        e.preventDefault();
        return;
      }
      const first = els[0];
      const last = els[els.length - 1];
      const active = document.activeElement;
      if (!drawerRef.current?.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };

    // Anything that still manages to take focus from outside (a tap on the dimmed page, a
    // screen reader cursor) is pulled back into the drawer.
    const onFocusIn = (e: FocusEvent) => {
      if (drawerRef.current && e.target instanceof Node && !drawerRef.current.contains(e.target)) {
        (focusable()[0] ?? closeButtonRef.current)?.focus();
      }
    };

    // The drawer is mobile-only: if the window grows to desktop width, close it so the page
    // is not left scroll-locked behind an invisible drawer.
    const desktop = window.matchMedia("(min-width: 768px)");
    const onBreakpoint = () => {
      if (desktop.matches) setOpen(false);
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);
    desktop.addEventListener("change", onBreakpoint);
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      html.style.overflow = previousHtmlOverflow;
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      desktop.removeEventListener("change", onBreakpoint);
    };
  }, [open]);

  return (
    <>
      {/* Below md: sticky top bar with the business name and a hamburger. */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-line bg-white px-4 md:hidden">
        <span className="min-w-0 truncate font-display text-base font-medium text-ink">{businessName}</span>
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open menu"
          aria-expanded={open}
          aria-controls="mobile-nav"
          className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-paper"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </header>

      {/* Below md: backdrop + full-height drawer with the same nav, sign-out and role badge. */}
      <div
        aria-hidden="true"
        onClick={() => setOpen(false)}
        className={`fixed inset-0 z-40 bg-ink/40 transition-opacity motion-reduce:transition-none md:hidden ${
          open ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <div
        ref={drawerRef}
        id="mobile-nav"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-white px-5 py-4 shadow-xl duration-200 motion-reduce:transition-none md:hidden ${
          // A transition uses the properties of the state it is heading *to*. Opening animates
          // transform only, so the drawer is visible (and focusable) immediately. Closing also
          // animates visibility, which flips to hidden only once the slide-out has finished.
          open
            ? "visible translate-x-0 transition-transform"
            : "invisible -translate-x-full transition-[transform,visibility]"
        }`}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <span className="font-display text-base font-medium text-ink">SAMA</span>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close menu"
            className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-paper"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <p className="mb-1 truncate text-sm text-ink-muted">{businessName}</p>
        <div className="mb-4 min-h-[1.25rem]">
          <RoleBadge role={role} />
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain">
          {showSwitcher(businesses, activeBusinessId, switchBusinessAction) && switchBusinessAction && (
            <BusinessSwitcher
              businesses={businesses}
              activeBusinessId={activeBusinessId}
              switchAction={switchBusinessAction}
            />
          )}
          <NavLinks
            items={items}
            pathname={pathname}
            mobile
            label="Dashboard mobile menu"
            onNavigate={() => setOpen(false)}
          />
        </div>
        <form action={signOutAction} className="border-t border-line pt-2">
          <button type="submit" className="flex min-h-[44px] w-full items-center px-3 text-left text-sm text-ink-muted hover:text-ink">
            Log out
          </button>
        </form>
      </div>

      {/* md and up: today's sidebar, kept in view while the page scrolls. */}
      <aside className="hidden w-60 shrink-0 flex-col self-start overflow-y-auto border-r border-line bg-white px-5 py-6 md:sticky md:top-0 md:flex md:h-screen">
        <span className="mb-8 font-display text-base font-medium text-ink">SAMA</span>
        <p className="mb-1 truncate text-sm text-ink-muted">{businessName}</p>
        <div className="mb-6 min-h-[1.25rem]">
          <RoleBadge role={role} />
        </div>
        {showSwitcher(businesses, activeBusinessId, switchBusinessAction) && switchBusinessAction && (
          <BusinessSwitcher
            businesses={businesses}
            activeBusinessId={activeBusinessId}
            switchAction={switchBusinessAction}
          />
        )}
        <NavLinks items={items} pathname={pathname} mobile={false} label="Dashboard" />
        <form action={signOutAction}>
          <button type="submit" className="px-3 py-2 text-left text-sm text-ink-muted hover:text-ink">
            Log out
          </button>
        </form>
      </aside>
    </>
  );
}
