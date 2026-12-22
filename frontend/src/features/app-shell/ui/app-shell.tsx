"use client";

import { FileText, Menu, Plus, UserRound, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/entities/session";
import { cn } from "@/shared/lib/utils";
import { buttonClasses } from "@/shared/ui/button";
import { Logo } from "@/shared/ui/logo";
import { UserMenu } from "./user-menu";

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  match: (p: string) => boolean;
  admin?: boolean;
}

const nav: NavItem[] = [
  { href: "/", label: "Documents", icon: <FileText />, match: (p) => p === "/" || p.startsWith("/documents") },
  { href: "/team", label: "Team", icon: <Users />, match: (p) => p.startsWith("/team"), admin: true },
  { href: "/profile", label: "Profile", icon: <UserRound />, match: (p) => p.startsWith("/profile") },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { isAdmin } = useAuth();
  return (
    <nav className="space-y-0.5" aria-label="Main">
      {nav
        .filter((n) => !n.admin || isAdmin)
        .map((n) => {
          const active = n.match(pathname);
          return (
            <Link
              key={n.href}
              href={n.href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors [&_svg]:size-[18px]",
                active
                  ? "bg-white text-slate-900 shadow-card ring-1 ring-slate-200/70 [&_svg]:text-brand-600"
                  : "text-slate-600 hover:bg-slate-200/50 hover:text-slate-900 [&_svg]:text-slate-400",
              )}
            >
              {n.icon}
              {n.label}
            </Link>
          );
        })}
    </nav>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Link href="/" onClick={onNavigate} aria-label="PaperSign home">
          <Logo />
        </Link>
      </div>
      <div className="px-3 pt-2 pb-4">
        <Link href="/documents/new" onClick={onNavigate} className={buttonClasses({ className: "w-full" })}>
          <Plus /> New document
        </Link>
      </div>
      <div className="flex-1 overflow-y-auto px-3">
        <NavLinks onNavigate={onNavigate} />
      </div>
      <div className="border-t border-slate-200/70 p-3">
        <UserMenu />
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const [drawer, setDrawer] = useState(false);
  const pathname = usePathname();
  // The field editor is a full-screen workspace with its own toolbar.
  const bare = /^\/documents\/[^/]+\/edit\/?$/.test(pathname);

  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [drawer]);

  if (bare) return <>{children}</>;

  return (
    <div className="min-h-dvh lg:pl-64">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200/70 bg-slate-100/60 backdrop-blur lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-slate-200/70 bg-white/85 px-2 backdrop-blur lg:hidden">
        <button
          type="button"
          onClick={() => setDrawer(true)}
          className="flex size-11 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100"
          aria-label="Open menu"
        >
          <Menu className="size-5" />
        </button>
        <Link href="/" className="flex-1" aria-label="PaperSign home">
          <Logo className="[&_svg]:size-7" />
        </Link>
        {pathname !== "/documents/new" ? (
          <Link href="/documents/new" className={buttonClasses({ size: "icon" })} aria-label="New document">
            <Plus className="size-5" />
          </Link>
        ) : null}
        <UserMenu compact />
      </header>

      {/* Mobile drawer */}
      {drawer ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="absolute inset-0 animate-fade-in bg-slate-950/40" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-72 max-w-[85vw] animate-slide-in-left bg-slate-50 shadow-overlay">
            <button
              type="button"
              onClick={() => setDrawer(false)}
              className="absolute top-3 right-3 flex size-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/60"
              aria-label="Close menu"
            >
              <X className="size-5" />
            </button>
            <SidebarContent onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      ) : null}

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}
