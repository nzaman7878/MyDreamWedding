import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export interface AuthShellProps {
  children: ReactNode;
  imageSrc: string;
  imageAlt: string;
  panelTitle: string;
  panelDescription: string;
}

export function AuthShell({
  children,
  imageSrc,
  imageAlt,
  panelTitle,
  panelDescription,
}: AuthShellProps) {
  return (
    <div className="grid min-h-dvh grid-cols-1 bg-surface text-on-surface lg:grid-cols-12">
      <main className="flex flex-col justify-between px-base py-xl sm:px-xl lg:col-span-6 lg:px-3xl">
        <header>
          <AuthBrand />
        </header>

        <div className="mx-auto my-2xl w-full max-w-(--container-md)">{children}</div>

        <footer className="text-center lg:text-left">
          <p className="text-[13px] leading-5 text-on-surface-secondary">
            Every detail. Every moment. Together.
          </p>
        </footer>
      </main>

      <aside className="relative hidden overflow-hidden bg-primary lg:col-span-6 lg:flex">
        <Image
          src={imageSrc}
          alt={imageAlt}
          fill
          priority
          sizes="50vw"
          className="object-cover"
        />
        <div className="absolute inset-x-0 bottom-0 flex flex-col gap-sm border-t border-white/15 bg-[#252824]/80 p-3xl">
          <p className="font-editorial text-[38px] font-medium leading-[44px] tracking-[-0.01em] text-on-primary text-balance">
            {panelTitle}
          </p>
          <p className="max-w-(--container-md) text-sm leading-[22px] text-on-primary/90">
            {panelDescription}
          </p>
        </div>
      </aside>
    </div>
  );
}

function AuthBrand() {
  return (
    <Link
      href="/"
      aria-label="MyDreamWedding home"
      className="inline-flex min-h-[44px] items-center gap-md rounded-sm text-primary transition-opacity duration-[120ms] ease-out hover:opacity-90"
    >
      <svg
        width="34"
        height="34"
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
      <span className="font-editorial text-2xl font-medium leading-8 tracking-tight text-on-surface">
        MyDreamWedding
      </span>
    </Link>
  );
}

export function AccountShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-lg bg-surface px-base py-lg text-on-surface">
      <AuthBrand />
      <div className="w-full max-w-(--container-md)">{children}</div>
    </main>
  );
}
