"use client";

/* État du backend, partagé par toute l'appli (un seul sondage, quel que soit le nombre de composants).

   checking : premier test en cours
   online   : joignable (et accès autorisé)
   locked   : joignable mais mot de passe requis
   offline  : injoignable — en production, l'ordinateur qui héberge le backend est éteint */

import { useSyncExternalStore } from "react";

import { BACKEND_CHECK } from "./api";

export type BackendStatus = "checking" | "online" | "locked" | "offline";

export interface BackendState {
  status: BackendStatus;
  authRequired: boolean;
  /** Le backend a répondu au moins une fois depuis l'ouverture de la page. */
  wasOnline: boolean;
}

const INITIAL: BackendState = { status: "checking", authRequired: false, wasOnline: false };
let state = INITIAL;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<void> | null = null;

function set(next: Partial<BackendState>) {
  const s = { ...state, ...next };
  if (s.status === "online") s.wasOnline = true;
  if (s.status === state.status && s.authRequired === state.authRequired && s.wasOnline === state.wasOnline) return;
  state = s;
  listeners.forEach((l) => l());
}

async function probe(): Promise<void> {
  try {
    const res = await fetch("/api/health", { cache: "no-store", signal: AbortSignal.timeout(8000) });
    const body = res.ok ? await res.json() : null;
    if (!body?.ok) return set({ status: "offline" });
    set({ status: body.authenticated ? "online" : "locked", authRequired: !!body.auth_required });
  } catch {
    set({ status: "offline" });
  }
}

/** Re-teste maintenant (après une connexion, un clic « réessayer », une requête en échec…). */
export function refreshBackend(): Promise<void> {
  if (!inflight) {
    inflight = probe().finally(() => {
      inflight = null;
      schedule();
    });
  }
  return inflight;
}

function schedule() {
  if (timer) clearTimeout(timer);
  if (!listeners.size) return;
  // en ligne : contrôle espacé ; hors ligne : on guette le retour plus souvent
  timer = setTimeout(refreshBackend, state.status === "online" ? 20000 : 6000);
}

const onWake = () => void refreshBackend();

function subscribe(l: () => void) {
  listeners.add(l);
  if (listeners.size === 1) {
    window.addEventListener(BACKEND_CHECK, onWake);
    window.addEventListener("focus", onWake);
    window.addEventListener("online", onWake);
    void refreshBackend();
  }
  return () => {
    listeners.delete(l);
    if (!listeners.size) {
      window.removeEventListener(BACKEND_CHECK, onWake);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("online", onWake);
      if (timer) clearTimeout(timer);
    }
  };
}

export function useBackend(): BackendState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => INITIAL,
  );
}

/** Nom / contact affichés quand le backend est éteint (variables Vercel). */
export const OWNER_NAME = process.env.NEXT_PUBLIC_OWNER_NAME || "Juline";
export const OWNER_CONTACT = process.env.NEXT_PUBLIC_OWNER_CONTACT || "";
