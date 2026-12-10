"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ExternalLink, Loader2, RotateCw } from "lucide-react";

import { api, type Song } from "@/lib/api";
import type { Score } from "@/lib/score";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Player } from "@/components/player/player";
import { Logo } from "@/components/site/logo";
import { STATUS_BADGE } from "@/components/site/song-card";
import { StepList } from "@/components/site/step-list";
import { cn } from "@/lib/utils";

export default function SongPage() {
  const { id } = useParams<{ id: string }>();
  const [song, setSong] = useState<Song | null>(null);
  const [score, setScore] = useState<Score | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await api.song(id);
      setSong(s);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [id]);

  useEffect(() => {
    // chargement initial (setState après await, pas de rendu en cascade)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (song?.has_score && !score) api.score(id).then(setScore).catch((e) => setError(String(e)));
  }, [id, score, song?.has_score]);

  useEffect(() => {
    if (song?.status !== "processing") return;
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, [load, song?.status]);

  const relaunch = async (restartFrom?: string) => {
    if (!song) return;
    try {
      setSong(await api.submit(song.url, restartFrom));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="page-atmosphere flex h-dvh flex-col">
      <header className="flex items-center gap-4 border-b px-4 py-3 sm:px-6">
        <Button asChild variant="ghost" size="icon" title="Accueil">
          <Link href="/">
            <ArrowLeft />
          </Link>
        </Button>
        <Link href="/" className="hidden sm:block">
          <Logo className="size-7" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-serif text-2xl leading-tight">{score?.title ?? song?.title ?? id}</h1>
          <p className="truncate text-xs text-muted-foreground">{score?.composer ?? song?.author ?? " "}</p>
        </div>
        <div className="hidden items-center gap-2 md:flex">
          {score?.bpm && <Badge variant="outline" className="font-mono">♩ = {Math.round(score.bpm)}</Badge>}
          {score?.timeSignature && (
            <Badge variant="outline" className="font-mono">
              {score.timeSignature[0]}/{score.timeSignature[1]}
            </Badge>
          )}
          {song && (
            <Badge variant="outline" className={cn(STATUS_BADGE[song.status].className)}>
              {STATUS_BADGE[song.status].label}
            </Badge>
          )}
          {song && !song.demo && (
            <Button asChild variant="ghost" size="icon-sm" title="Vidéo d'origine">
              <a href={song.url} target="_blank" rel="noreferrer">
                <ExternalLink />
              </a>
            </Button>
          )}
        </div>
      </header>

      <main className="min-h-0 flex-1 p-3 sm:p-5">
        {error && !song ? (
          <Centered>
            <p className="text-sm text-destructive">{error}</p>
            <Button asChild variant="outline">
              <Link href="/">Retour à l&apos;accueil</Link>
            </Button>
          </Centered>
        ) : !song || (song.has_score && !score) ? (
          <Centered>
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </Centered>
        ) : score ? (
          <Player score={score} />
        ) : (
          <div className="mx-auto grid max-w-5xl gap-6 py-6 lg:grid-cols-[1fr_1.3fr]">
            <div className="space-y-5">
              <div className="overflow-hidden rounded-2xl border bg-card">
                {song.thumbnail && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={song.thumbnail} alt="" className="aspect-video w-full object-cover" />
                )}
              </div>
              <div className="rounded-2xl border bg-card/60 p-5">
                <p className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">Avancement global</p>
                <p className="mt-1 font-serif text-5xl">{Math.round(song.progress * 100)} %</p>
                <Progress value={song.progress * 100} className="mt-4" />
                <p className="mt-4 text-sm text-muted-foreground">
                  {song.status === "processing"
                    ? "Le traitement tourne en tâche de fond — tu peux fermer cette page."
                    : song.status === "error"
                      ? "Une étape a échoué. Corrige puis relance : le pipeline reprendra à cette étape."
                      : "Toutes les étapes codées sont terminées. La partition apparaîtra ici quand le pipeline sera complet."}
                </p>
                <Button
                  className="mt-4"
                  variant="secondary"
                  disabled={song.status === "processing"}
                  onClick={() => relaunch()}
                >
                  <RotateCw /> Reprendre le traitement
                </Button>
              </div>
            </div>
            <div className="rounded-2xl border bg-card/40 p-3 sm:p-5">
              <p className="mb-3 px-3 font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
                Pipeline — survole une étape terminée pour la refaire
              </p>
              <StepList steps={song.steps} onRestartFrom={(s) => relaunch(s)} />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex h-full flex-col items-center justify-center gap-4">{children}</div>;
}
