"use client";

import { useState } from "react";
import { ArrowRight, KeyRound, Loader2, Mail, Moon, RotateCw, WifiOff } from "lucide-react";

import { api } from "@/lib/api";
import { OWNER_CONTACT, OWNER_NAME, refreshBackend, useBackend } from "@/lib/backend-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";

/**
 * Enveloppe toute l'appli :
 *  - mot de passe requis -> écran de connexion ;
 *  - backend éteint dès l'arrivée -> page « fermé pour l'instant » avec le contact ;
 *  - backend coupé en cours de route -> simple bandeau (ce qui est chargé reste jouable).
 */
export function AccessGate({ children }: { children: React.ReactNode }) {
  const { status, wasOnline } = useBackend();

  if (status === "locked") return <LoginScreen />;
  if (status === "offline" && !wasOnline) return <ClosedScreen />;
  if (status === "checking" && !wasOnline)
    return (
      <Shell>
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </Shell>
    );
  return (
    <>
      {children}
      {status === "offline" && <LostBanner />}
    </>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="page-atmosphere relative flex min-h-dvh flex-col items-center justify-center px-5 py-16">
      <div className="pointer-events-none absolute top-1/4 left-1/2 size-[28rem] -translate-x-1/2 rounded-full bg-primary/10 blur-3xl" />
      <div className="relative flex w-full max-w-md flex-col items-center text-center">{children}</div>
    </div>
  );
}

function Brand() {
  return (
    <div className="mb-10 flex items-center gap-2.5">
      <Logo className="size-8" />
      <span className="font-serif text-3xl leading-none tracking-tight">PianoTrace</span>
    </div>
  );
}

function ContactButton({ variant = "default" }: { variant?: "default" | "secondary" }) {
  if (!OWNER_CONTACT) return null;
  return (
    <Button asChild variant={variant}>
      <a href={OWNER_CONTACT} target={OWNER_CONTACT.startsWith("http") ? "_blank" : undefined} rel="noreferrer">
        <Mail /> Contacter {OWNER_NAME}
      </a>
    </Button>
  );
}

function LoginScreen() {
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) return;
    setPending(true);
    setError(null);
    try {
      await api.login(password);
      await refreshBackend();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPassword("");
    } finally {
      setPending(false);
    }
  };

  return (
    <Shell>
      <Brand />
      <div className="rise-in w-full rounded-2xl border bg-card/70 p-7 text-left backdrop-blur sm:p-8">
        <div className="mb-5 flex size-10 items-center justify-center rounded-full border bg-background/50">
          <KeyRound className="size-4 text-primary" />
        </div>
        <h1 className="font-serif text-4xl leading-tight">Atelier privé</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Entre le mot de passe que {OWNER_NAME} t&apos;a donné. Il sera mémorisé sur cet appareil.
        </p>
        <form onSubmit={submit} className="mt-6 flex flex-col gap-3">
          <Input
            type="password"
            autoFocus
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mot de passe"
            className="h-12 bg-background/60"
            aria-invalid={!!error}
          />
          <Button type="submit" size="lg" className="h-12" disabled={pending || !password}>
            {pending ? <Loader2 className="animate-spin" /> : <ArrowRight />}
            Entrer
          </Button>
          {error && <p className="text-sm text-destructive">{error}</p>}
        </form>
      </div>
      {OWNER_CONTACT && (
        <p className="mt-6 text-xs text-muted-foreground">
          Pas de mot de passe ?{" "}
          <a href={OWNER_CONTACT} className="underline underline-offset-4 hover:text-foreground">
            Demande-le à {OWNER_NAME}
          </a>
        </p>
      )}
    </Shell>
  );
}

function ClosedScreen() {
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    await refreshBackend();
    setRetrying(false);
  };

  return (
    <Shell>
      <Brand />
      <div className="rise-in flex flex-col items-center">
        <div className="mb-6 flex size-14 items-center justify-center rounded-full border bg-card/60">
          <Moon className="size-6 text-primary" />
        </div>
        <h1 className="font-serif text-5xl leading-[1.05]">
          Le piano est <em className="text-primary">fermé</em> pour l&apos;instant.
        </h1>
        <p className="mt-5 max-w-sm text-sm leading-relaxed text-muted-foreground">
          PianoTrace tourne sur l&apos;ordinateur de {OWNER_NAME}, qui est éteint ou en veille. Les partitions
          reviendront dès qu&apos;il sera rallumé — cette page se rouvrira toute seule.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-2">
          <ContactButton />
          <Button variant={OWNER_CONTACT ? "ghost" : "secondary"} onClick={retry} disabled={retrying}>
            {retrying ? <Loader2 className="animate-spin" /> : <RotateCw />} Réessayer
          </Button>
        </div>
        {process.env.NODE_ENV === "development" && (
          <code className="mt-10 rounded-md bg-muted px-3 py-1.5 font-mono text-xs text-muted-foreground">
            cd backend &amp;&amp; uv run uvicorn app.main:app --reload
          </code>
        )}
      </div>
    </Shell>
  );
}

function LostBanner() {
  return (
    <div className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div
        className={cn(
          "rise-in flex max-w-xl items-center gap-3 rounded-full border bg-card/90 py-2 pl-4 text-sm shadow-lg backdrop-blur",
          OWNER_CONTACT ? "pr-2" : "pr-4",
        )}
      >
        <WifiOff className="size-4 shrink-0 text-destructive" />
        <span className="text-muted-foreground">
          L&apos;ordinateur de {OWNER_NAME} ne répond plus — ce qui est déjà chargé reste jouable.
        </span>
        <ContactButton variant="secondary" />
      </div>
    </div>
  );
}
