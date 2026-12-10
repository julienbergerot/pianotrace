import type { Score } from "./score";

// Relatif : Next relaie /api/* vers le backend (voir next.config.ts).
export const API_URL = "";

/** Événement émis quand une requête révèle un changement d'état du backend (401, coupure…). */
export const BACKEND_CHECK = "pianotrace:backend-check";

export class AuthError extends Error {}

export type StepStatus = "todo" | "running" | "done" | "error" | "interrupted" | "planned";
export type SongStatus = "processing" | "error" | "ready" | "pending";

export interface StepState {
  id: string;
  label: string;
  description: string;
  implemented: boolean;
  status: StepStatus;
  progress: number;
  message: string | null;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
}

export interface Song {
  id: string;
  url: string;
  title: string | null;
  author: string | null;
  thumbnail: string | null;
  duration: number | null;
  created_at: string | null;
  demo: boolean;
  status: SongStatus;
  progress: number;
  current_step: string | null;
  has_score: boolean;
  steps: StepState[];
  updated_at: string | null;
}

export interface PipelineStep {
  id: string;
  label: string;
  description: string;
  implemented: boolean;
}

function notify() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(BACKEND_CHECK));
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...init?.headers },
      cache: "no-store",
      credentials: "same-origin",
    });
  } catch (e) {
    notify(); // réseau coupé / backend injoignable
    throw e;
  }
  if (res.status === 401 && path !== "/api/login") {
    notify();
    throw new AuthError("Mot de passe requis.");
  }
  if (res.status >= 500) notify(); // proxy : backend éteint (502/504/530…)
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : JSON.stringify(body.detail);
    } catch {}
    throw new Error(detail || `Erreur ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: (signal?: AbortSignal) =>
    request<{ ok: boolean; auth_required: boolean; authenticated: boolean }>("/api/health", { signal }),
  login: (password: string) => request<{ ok: boolean }>("/api/login", { method: "POST", body: JSON.stringify({ password }) }),
  logout: () => request<{ ok: boolean }>("/api/logout", { method: "POST" }),
  pipeline: () => request<PipelineStep[]>("/api/pipeline"),
  songs: () => request<Song[]>("/api/songs"),
  song: (id: string) => request<Song>(`/api/songs/${encodeURIComponent(id)}`),
  score: (id: string) => request<Score>(`/api/songs/${encodeURIComponent(id)}/score`),
  submit: (url: string, restartFrom?: string) =>
    request<Song>("/api/songs", {
      method: "POST",
      body: JSON.stringify({ url, restart_from: restartFrom ?? null }),
    }),
};

export const DEMO_SONG_ID = "demo-fur-elise";
