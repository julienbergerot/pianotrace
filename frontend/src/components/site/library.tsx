"use client";

import { useCallback, useEffect, useState } from "react";
import { Library as LibraryIcon, ServerOff } from "lucide-react";

import { api, type Song } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionHeading } from "./section-heading";
import { SongCard } from "./song-card";

export const SONGS_CHANGED = "pianotrace:songs-changed";

export function Library() {
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(() => {
    api
      .songs()
      .then((s) => {
        setSongs(s);
        setError(false);
      })
      .catch(() => setError(true));
  }, []);

  useEffect(() => {
    load();
    window.addEventListener(SONGS_CHANGED, load);
    return () => window.removeEventListener(SONGS_CHANGED, load);
  }, [load]);

  // rafraîchit tant qu'une musique est en traitement
  const anyProcessing = songs?.some((s) => s.status === "processing");
  useEffect(() => {
    if (!anyProcessing) return;
    const id = setInterval(load, 2000);
    return () => clearInterval(id);
  }, [anyProcessing, load]);

  return (
    <section id="bibliotheque" className="scroll-mt-20">
      <SectionHeading
        kicker="Bibliothèque"
        title="Tes morceaux"
        aside={songs && <span className="font-mono text-xs text-muted-foreground">{songs.length} dossier(s) dans backend/data</span>}
      >
        Chaque vidéo importée vit dans son propre dossier côté backend. Clique sur une carte pour suivre son traitement ou
        ouvrir la partition.
      </SectionHeading>

      {error ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-14 text-center">
          <ServerOff className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">La bibliothèque est momentanément indisponible.</p>
        </div>
      ) : songs === null ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="aspect-[4/3.4] rounded-xl" />
          ))}
        </div>
      ) : songs.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-6 py-14 text-center">
          <LibraryIcon className="size-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Aucun morceau pour l&apos;instant — importe ta première vidéo ci-dessous.</p>
        </div>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {songs.map((s) => (
            <SongCard key={s.id} song={s} />
          ))}
        </div>
      )}
    </section>
  );
}
