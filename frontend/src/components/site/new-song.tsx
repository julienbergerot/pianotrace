"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Link2, Loader2, RotateCw } from "lucide-react";

import { api, type Song } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { SONGS_CHANGED } from "./library";
import { SectionHeading } from "./section-heading";
import { STATUS_BADGE } from "./song-card";
import { StepList } from "./step-list";
import { cn } from "@/lib/utils";

export function NewSong() {
  const [url, setUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [song, setSong] = useState<Song | null>(null);

  const submit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!url.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const s = await api.submit(url.trim());
      setSong(s);
      window.dispatchEvent(new Event(SONGS_CHANGED));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  };

  // suivi en direct
  useEffect(() => {
    if (!song || song.status !== "processing") return;
    const id = setInterval(async () => {
      try {
        const s = await api.song(song.id);
        setSong(s);
        if (s.status !== "processing") window.dispatchEvent(new Event(SONGS_CHANGED));
      } catch {}
    }, 1000);
    return () => clearInterval(id);
  }, [song]);

  const resumed = song && song.steps.some((s) => s.status === "done") && song.status === "processing";

  return (
    <section id="nouvelle" className="scroll-mt-20">
      <SectionHeading kicker="Nouvelle musique" title={<>Colle un lien, <em className="text-primary">on s&apos;occupe du reste.</em></>}>
        Une URL YouTube suffit. Si la vidéo a déjà été importée, le traitement reprend exactement à l&apos;étape où il
        s&apos;était arrêté — rien n&apos;est refait inutilement.
      </SectionHeading>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <form
          onSubmit={submit}
          className="relative overflow-hidden rounded-2xl border bg-card/70 p-6 sm:p-8"
        >
          <div className="pointer-events-none absolute -top-24 -right-24 size-64 rounded-full bg-primary/10 blur-3xl" />
          <label htmlFor="yt-url" className="text-sm font-medium">
            Lien de la vidéo
          </label>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Link2 className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="yt-url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=…"
                className="h-12 bg-background/60 pl-9 font-mono text-sm"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <Button type="submit" size="lg" className="h-12" disabled={submitting || !url.trim()}>
              {submitting ? <Loader2 className="animate-spin" /> : <ArrowRight />}
              Transcrire
            </Button>
          </div>
          {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

          <ul className="mt-8 grid gap-3 text-sm text-muted-foreground sm:grid-cols-2">
            <Tip title="Le bon format">
              Les vidéos « notes qui tombent » avec un clavier visible en bas donnent les meilleurs résultats.
            </Tip>
            <Tip title="Reprise automatique">
              Re-soumettre une URL relance seulement les étapes manquantes, même après un arrêt du serveur.
            </Tip>
            <Tip title="Tout en local">
              Pas de base de données : un dossier par vidéo dans <code className="font-mono text-xs">backend/data</code>.
            </Tip>
            <Tip title="Liens acceptés">
              <code className="font-mono text-xs">watch?v=</code>, <code className="font-mono text-xs">youtu.be/</code>,{" "}
              <code className="font-mono text-xs">shorts/</code>…
            </Tip>
          </ul>
        </form>

        <div className="rounded-2xl border bg-card/40 p-6 sm:p-8">
          {song ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
                    {resumed ? "Reprise du traitement" : "Traitement"}
                  </p>
                  <h3 className="mt-1 truncate font-serif text-2xl">{song.title ?? song.id}</h3>
                  {song.author && <p className="text-xs text-muted-foreground">{song.author}</p>}
                </div>
                <span className={cn("shrink-0 rounded-full border px-2 py-0.5 text-xs", STATUS_BADGE[song.status].className)}>
                  {STATUS_BADGE[song.status].label}
                </span>
              </div>
              <Progress value={song.progress * 100} />
              <StepList steps={song.steps} />
              <div className="flex flex-wrap gap-2">
                <Button asChild variant="secondary">
                  <Link href={`/songs/${song.id}`}>
                    Ouvrir <ArrowRight />
                  </Link>
                </Button>
                {song.status !== "processing" && (
                  <Button variant="ghost" onClick={() => submit()}>
                    <RotateCw /> Relancer
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <div className="flex h-full min-h-64 flex-col items-center justify-center gap-3 text-center">
              <div className="flex gap-1">
                {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                  <span
                    key={i}
                    className="h-8 w-2 rounded-sm bg-white/[0.06]"
                    style={{ height: `${14 + ((i * 7) % 5) * 6}px` }}
                  />
                ))}
              </div>
              <p className="max-w-xs text-sm text-muted-foreground">
                La progression de chaque étape s&apos;affichera ici en direct.
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function Tip({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="rounded-lg border border-white/[0.06] bg-background/30 p-3">
      <p className="mb-1 text-xs font-medium text-foreground">{title}</p>
      <p className="text-xs leading-relaxed">{children}</p>
    </li>
  );
}
