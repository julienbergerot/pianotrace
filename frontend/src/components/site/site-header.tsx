"use client";

import Link from "next/link";
import { LogOut } from "lucide-react";

import { api } from "@/lib/api";
import { refreshBackend, useBackend } from "@/lib/backend-status";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

const LABEL = { checking: "…", online: "en ligne", locked: "verrouillé", offline: "hors ligne" } as const;

export function SiteHeader() {
  const { status, authRequired } = useBackend();
  const logout = async () => {
    await api.logout().catch(() => {});
    await refreshBackend();
  };
  return (
    <header className="sticky top-0 z-40 border-b border-transparent bg-background/70 backdrop-blur-xl supports-[backdrop-filter]:bg-background/55">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo className="size-7" />
          <span className="font-serif text-2xl leading-none tracking-tight">PianoTrace</span>
        </Link>
        <nav className="hidden items-center gap-7 text-sm text-muted-foreground md:flex">
          <Link href="/#fonctionnement" className="transition-colors hover:text-foreground">
            Fonctionnement
          </Link>
          <Link href="/#bibliotheque" className="transition-colors hover:text-foreground">
            Bibliothèque
          </Link>
          <Link href="/#nouvelle" className="transition-colors hover:text-foreground">
            Nouvelle musique
          </Link>
        </nav>
        <div className="flex items-center gap-1.5">
          <div
            className="flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] text-muted-foreground"
            title="État du serveur d'analyse"
          >
            <span
              className={cn(
                "size-1.5 rounded-full",
                status === "online"
                  ? "bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400"
                  : status === "checking"
                    ? "bg-muted-foreground"
                    : "bg-destructive",
              )}
            />
            {LABEL[status]}
          </div>
          {authRequired && status === "online" && (
            <Button variant="ghost" size="icon-sm" onClick={logout} title="Se déconnecter">
              <LogOut />
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
