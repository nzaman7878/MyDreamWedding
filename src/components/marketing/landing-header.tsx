"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

const NAV_LINKS = [
  { href: "#experience", label: "Features" },
  { href: "#how-it-works", label: "How It Works" },
  { href: "#wedding-websites", label: "Wedding Websites" },
  { href: "#memories", label: "Gallery" },
] as const;

export function LandingHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpen(false);
        toggleRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-30 border-b border-outline bg-surface">
      <div className="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-lg px-base md:px-xl">
        <Link
          href="#top"
          aria-label="MyDreamWedding home"
          className="inline-flex min-h-[44px] items-center gap-md rounded-sm text-primary transition-opacity duration-[120ms] ease-out hover:opacity-90"
        >
          <svg
            width="36"
            height="36"
            viewBox="0 0 36 36"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect x="1" y="1" width="34" height="34" rx="6" stroke="#B39A68" strokeWidth="1" />
            <path
              d="M9 28V16C9 11.5 13.5 8.5 18 7C22.5 8.5 27 11.5 27 16V28"
              stroke="#243D32"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="15.5" cy="19.5" r="3.5" stroke="#243D32" strokeWidth="1.4" />
            <circle cx="20.5" cy="19.5" r="3.5" stroke="#B39A68" strokeWidth="1.4" />
            <path d="M7 28H29" stroke="#243D32" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <span className="flex flex-col leading-none">
            <span className="font-editorial text-2xl font-medium leading-7 tracking-tight text-on-surface">
              MyDreamWedding
            </span>
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-on-surface-secondary">
              Every moment, together
            </span>
          </span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-xl lg:flex">
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex min-h-[44px] items-center rounded-sm px-xs text-sm font-medium leading-5 text-on-surface-secondary transition-colors duration-[120ms] ease-out hover:text-on-surface"
            >
              {item.label}
            </a>
          ))}
        </nav>

        <div className="hidden items-center gap-base lg:flex">
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-sm px-base py-sm text-sm font-medium leading-5 text-on-surface transition-colors duration-[120ms] ease-out hover:bg-surface-muted"
          >
            Sign In
          </Link>
          <Link
            href="/signup"
            className="inline-flex min-h-[44px] items-center justify-center rounded-sm bg-primary px-lg py-sm text-sm font-medium leading-5 text-on-primary transition-colors duration-[120ms] ease-out hover:bg-primary-hover"
          >
            Plan Your Wedding
          </Link>
        </div>

        <button
          ref={toggleRef}
          type="button"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          onClick={() => setMenuOpen((open) => !open)}
          className="inline-flex h-[44px] w-[44px] cursor-pointer items-center justify-center rounded-sm text-on-surface transition-colors duration-[120ms] ease-out hover:bg-surface-muted lg:hidden"
        >
          {menuOpen ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" strokeLinecap="round" />
            </svg>
          )}
        </button>
      </div>

      {menuOpen ? (
        <nav
          id="mobile-nav"
          aria-label="Mobile"
          className="flex flex-col gap-sm border-t border-outline bg-surface-elevated px-base py-lg lg:hidden"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-[44px] items-center rounded-sm px-xs text-sm font-medium leading-5 text-on-surface hover:bg-surface-muted"
            >
              {item.label}
            </a>
          ))}
          <div className="mt-sm flex flex-col gap-sm border-t border-outline pt-base">
            <Link
              href="/login"
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-sm border border-outline-strong text-sm font-medium text-on-surface hover:border-primary"
            >
              Sign In
            </Link>
            <Link
              href="/signup"
              onClick={() => setMenuOpen(false)}
              className="inline-flex min-h-[44px] items-center justify-center rounded-sm bg-primary text-sm font-medium text-on-primary hover:bg-primary-hover"
            >
              Plan Your Wedding
            </Link>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
