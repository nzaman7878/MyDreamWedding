"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/format";

export interface WorkspaceShellProps {
  weddingTitle: string;
  weddingDateLabel: string;
  cityLabel: string | null;
  userName: string;
  userInitials: string;
  role: "ADMIN" | "MANAGER";
  children: ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  section: "Workspace" | "Settings";
  adminOnly?: boolean;
}

const NAV_ITEMS: readonly NavItem[] = [
  { href: "/app", label: "Dashboard", section: "Workspace" },
  { href: "/app/events", label: "Events", section: "Workspace" },
  { href: "/app/tasks", label: "Tasks", section: "Workspace" },
  { href: "/app/guests", label: "Guests", section: "Workspace" },
  { href: "/app/vendors", label: "Vendors", section: "Workspace" },
  { href: "/app/expenses", label: "Expenses", section: "Workspace" },
  { href: "/app/website", label: "Website", section: "Workspace" },
  { href: "/app/livestream", label: "Livestream", section: "Workspace" },
  { href: "/app/photos", label: "Photos", section: "Workspace" },
  { href: "/app/settings/wedding", label: "Wedding Details", section: "Settings" },
  { href: "/app/settings/members", label: "Wedding Members", section: "Settings" },
];

function NavIcon({ href }: { href: string }) {
  if (href === "/app") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true" className="shrink-0">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    );
  }
  if (href === "/app/events") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true" className="shrink-0">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" strokeLinecap="round" />
      </svg>
    );
  }
  if (href === "/app/tasks") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true" className="shrink-0">
        <rect x="3" y="3" width="18" height="18" rx="2" />
        <path d="M8 12l2.5 2.5L16 9" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (href === "/app/guests") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true" className="shrink-0">
        <path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2" strokeLinecap="round" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" strokeLinecap="round" />
      </svg>
    );
  }
  if (href === "/app/vendors") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true" className="shrink-0">
        <path d="M3 9l2-5h14l2 5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4 9v10a2 2 0 002 2h12a2 2 0 002-2V9" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M9 21v-6h6v6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (href === "/app/expenses") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true" className="shrink-0">
        <path d="M6 4h12M6 8h12M14 4c0 3-2.5 5-6 5l7 11" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (href === "/app/website") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true" className="shrink-0">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 010 18M12 3a14 14 0 000 18" strokeLinecap="round" />
      </svg>
    );
  }
  if (href === "/app/livestream") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true" className="shrink-0">
        <rect x="2" y="5" width="14" height="14" rx="2" />
        <path d="M16 10l6-3v10l-6-3v-4z" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (href === "/app/photos") {
    return (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true" className="shrink-0">
        <rect x="3" y="4" width="18" height="16" rx="2" />
        <circle cx="8.5" cy="9.5" r="1.5" />
        <path d="M21 15l-5-5L5 20" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" aria-hidden="true" className="shrink-0">
      <circle cx="12" cy="12" r="3" />
      <path
        d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33h.01a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82v.01a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function BrandMark() {
  return (
    <svg width="32" height="32" viewBox="0 0 36 36" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="shrink-0">
      <rect x="1" y="1" width="34" height="34" rx="6" stroke="#B39A68" strokeWidth="1" />
      <path d="M9 28V16C9 11.5 13.5 8.5 18 7C22.5 8.5 27 11.5 27 16V28" stroke="#243D32" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="15.5" cy="19.5" r="3.5" stroke="#243D32" strokeWidth="1.4" />
      <circle cx="20.5" cy="19.5" r="3.5" stroke="#B39A68" strokeWidth="1.4" />
      <path d="M7 28H29" stroke="#243D32" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

export function WorkspaceShell({
  weddingTitle,
  weddingDateLabel,
  cityLabel,
  userName,
  userInitials,
  role,
  children,
}: WorkspaceShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpenRef = useRef(false);

  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || role === "ADMIN");
  function isNavItemActive(href: string): boolean {
    if (href === "/app") return pathname === "/app";
    return pathname === href || pathname.startsWith(`${href}/`);
  }
  const activeLabel =
    pathname === "/app/photos/qr"
      ? "Guest Gallery & QR"
      : (visibleNavItems.find((item) => isNavItemActive(item.href))?.label ?? "Workspace");

  useEffect(() => {
    if (drawerOpen) {
      wasOpenRef.current = true;
      closeButtonRef.current?.focus();

      function handleKeyDown(event: KeyboardEvent) {
        if (event.key === "Tab") {
          const drawer = closeButtonRef.current?.closest('[role="dialog"]');
          const controls = drawer?.querySelectorAll<HTMLElement>("button:not([disabled]), a[href]");
          if (!controls?.length) return;
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (document.activeElement === (event.shiftKey ? first : last)) {
            event.preventDefault();
            (event.shiftKey ? last : first)?.focus();
          }
        }
        if (event.key === "Escape") {
          setDrawerOpen(false);
        }
      }
      window.addEventListener("keydown", handleKeyDown);
      const desktop = window.matchMedia?.("(min-width: 64rem)");
      const closeOnDesktop = () => {
        if (desktop?.matches) setDrawerOpen(false);
      };
      desktop?.addEventListener("change", closeOnDesktop);
      return () => {
        window.removeEventListener("keydown", handleKeyDown);
        desktop?.removeEventListener("change", closeOnDesktop);
      };
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      menuButtonRef.current?.focus();
    }
  }, [drawerOpen]);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  const navContent = (onNavigate?: () => void) => (
    <nav aria-label="Workspace navigation" className="flex flex-1 flex-col gap-md overflow-y-auto px-md py-sm">
      <div className="flex flex-col">
        <p className="px-md text-xs font-semibold uppercase leading-4 tracking-[0.08em] text-on-surface-secondary">
          Workspace
        </p>
        {visibleNavItems.filter((item) => item.section === "Workspace").map((item) => {
          const active = isNavItemActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
              className={cn(
                "flex min-h-[44px] items-center gap-md rounded-sm px-md py-sm text-[15px] font-medium leading-5 transition-colors duration-[120ms] ease-out",
                active
                  ? "bg-primary-subtle text-primary"
                  : "text-on-surface-secondary hover:bg-surface hover:text-on-surface",
              )}
            >
              <NavIcon href={item.href} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>

      <div className="flex flex-col">
        <p className="px-md text-xs font-semibold uppercase leading-4 tracking-[0.08em] text-on-surface-secondary">
          Settings
        </p>
        {visibleNavItems.filter((item) => item.section === "Settings").map((item) => {
          const active = isNavItemActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              onClick={onNavigate}
              className={cn(
                "flex min-h-[44px] items-center gap-md rounded-sm px-md py-sm text-[15px] font-medium leading-5 transition-colors duration-[120ms] ease-out",
                active
                  ? "bg-primary-subtle text-primary"
                  : "text-on-surface-secondary hover:bg-surface hover:text-on-surface",
              )}
            >
              <NavIcon href={item.href} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );

  const memberFooter = (
    <div className="border-t border-outline px-md py-base">
      <div className="flex items-center gap-sm px-xs">
        <div
          aria-hidden="true"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-on-surface"
        >
          {userInitials}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium leading-4 text-on-surface">{userName}</p>
          <p className="text-sm leading-5 text-on-surface-secondary">
            {role === "ADMIN" ? "Admin" : "Manager"}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleSignOut}
        disabled={signingOut}
        className="mt-sm flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-sm border border-outline bg-surface-elevated px-md text-sm font-medium text-on-surface transition-colors duration-[120ms] ease-out hover:border-primary disabled:opacity-50"
      >
        {signingOut ? "Signing Out..." : "Sign Out"}
      </button>
    </div>
  );

  return (
    <div className="flex min-h-dvh bg-surface text-on-surface">
      <a
        inert={drawerOpen}
        href="#workspace-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-base focus:top-base focus:z-50 focus:inline-flex focus:min-h-[44px] focus:items-center focus:rounded-sm focus:bg-primary focus:px-base focus:py-sm focus:text-sm focus:font-medium focus:text-on-primary"
      >
        Skip to main content
      </a>
      {/* Desktop persistent sidebar (248px) */}
      <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r border-outline bg-surface-elevated lg:flex">
        <div className="border-b border-outline px-lg py-md">
          <Link
            href="/app"
            aria-label="MyDreamWedding dashboard"
            className="inline-flex min-h-[44px] items-center gap-sm rounded-sm text-primary"
          >
            <BrandMark />
            <span className="font-editorial text-xl font-medium leading-6 tracking-tight text-on-surface">
              MyDreamWedding
            </span>
          </Link>
          <div className="mt-sm border-t border-outline pt-sm">
            <p className="truncate text-xs font-semibold leading-4 text-on-surface">
              {weddingTitle}
            </p>
            <p className="mt-0.5 truncate text-sm leading-5 tabular-nums text-on-surface-secondary">
              {cityLabel ? `${weddingDateLabel} · ${cityLabel}` : weddingDateLabel}
            </p>
          </div>
        </div>
        {navContent()}
        {memberFooter}
      </aside>

      {/* Main workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header inert={drawerOpen} className="sticky top-0 z-20 flex h-[60px] lg:hidden items-center justify-between gap-base border-b border-outline bg-surface-elevated px-base lg:px-xl">
          <div className="flex min-w-0 items-center gap-md">
            <button
              ref={menuButtonRef}
              type="button"
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              aria-controls="workspace-mobile-drawer"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-sm text-on-surface hover:bg-surface-muted lg:hidden"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
              </svg>
            </button>
            <div className="min-w-0">
              <nav
                aria-label="Breadcrumb"
                className="hidden items-center gap-xs text-xs font-medium leading-4 text-on-surface-secondary sm:flex"
              >
                <span className="truncate">{weddingTitle}</span>
                <span aria-hidden="true">/</span>
                <span className="text-on-surface">{activeLabel}</span>
              </nav>
              <p className="truncate text-base font-semibold leading-6 text-on-surface sm:hidden">
                {activeLabel}
              </p>
            </div>
          </div>

        </header>

        {/* Mobile navigation drawer */}
        {drawerOpen ? (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              aria-hidden="true"
              onClick={() => setDrawerOpen(false)}
              className="fixed inset-0 bg-[#252824]/45"
            />
            <div
              id="workspace-mobile-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Workspace navigation"
              className="relative flex h-full w-[280px] max-w-[85vw] flex-col border-r border-outline bg-surface-elevated"
            >
              <div className="flex items-start justify-between gap-sm border-b border-outline px-base py-base">
                <div className="min-w-0 flex-1 overflow-hidden">
                  <p className="truncate font-editorial text-lg font-medium leading-6 text-on-surface">
                    MyDreamWedding
                  </p>
                  <p className="truncate text-xs font-semibold text-on-surface">{weddingTitle}</p>
                  <p className="truncate text-[12px] tabular-nums text-on-surface-secondary">
                    {cityLabel ? `${weddingDateLabel} · ${cityLabel}` : weddingDateLabel}
                  </p>
                </div>
                <button
                  ref={closeButtonRef}
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setDrawerOpen(false)}
                  className="inline-flex h-[44px] w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-sm text-on-surface-secondary hover:bg-surface-muted hover:text-on-surface"
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
              {navContent(() => setDrawerOpen(false))}
              {memberFooter}
            </div>
          </div>
        ) : null}

        <main
          inert={drawerOpen}
          id="workspace-main"
          tabIndex={-1}
          className="mx-auto flex w-full max-w-7xl flex-1 flex-col p-base focus:outline-none lg:p-xl"
        >
          {children}
        </main>
      </div>
    </div>
  );
}
