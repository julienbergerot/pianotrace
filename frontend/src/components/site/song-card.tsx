import Link from "next/link";
import { ArrowUpRight, Clock } from "lucide-react";

import type { Song } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { cn, formatTime } from "@/lib/utils";
import { StepBar } from "./step-list";

export const STATUS_BADGE: Record<Song["status"], { label: string; className: string }> = {
  ready: { label: "Prête", className: "bg-emerald-400/12 text-emerald-300 border-emerald-400/20" },
  processing: { label: "En traitement", className: "bg-primary/12 text-primary border-primary/25" },
  pending: { label: "En attente", className: "bg-white/5 text-muted-foreground border-white/10" },
  error: { label: "Erreur", className: "bg-destructive/12 text-destructive border-destructive/25" },
};

export function SongCard({ song }: { song: Song }) {
  const badge = STATUS_BADGE[song.status];
  const done = song.steps.filter((s) => s.status === "done").length;
  return (
    <Link
      href={`/songs/${song.id}`}
      className="group relative flex flex-col overflow-hidden rounded-xl border bg-card/70 transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-[0_20px_60px_-25px] hover:shadow-primary/30"
    >
      <div className="relative aspect-video overflow-hidden bg-[#0d0b09]">
        {song.thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={song.thumbnail}
            alt=""
            className="h-full w-full object-cover opacity-80 transition-all duration-500 group-hover:scale-[1.03] group-hover:opacity-100"
          />
        ) : (
          <GeneratedCover seed={song.id} />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-card via-card/10 to-transparent" />
        <div className="absolute top-3 left-3 flex gap-1.5">
          <Badge variant="outline" className={cn("backdrop-blur", badge.className)}>
            {badge.label}
          </Badge>
          {song.demo && (
            <Badge variant="outline" className="border-white/15 bg-black/40 text-ivory/80 backdrop-blur">
              Démo
            </Badge>
          )}
        </div>
        <ArrowUpRight className="absolute top-3 right-3 size-4 text-ivory/0 transition-colors group-hover:text-ivory/80" />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4 pt-1">
        <div className="min-w-0">
          <h3 className="line-clamp-2 font-serif text-xl leading-tight">{song.title ?? song.id}</h3>
          <p className="mt-1 truncate text-xs text-muted-foreground">{song.author ?? "Récupération des infos…"}</p>
        </div>
        <div className="mt-auto space-y-2">
          <StepBar steps={song.steps} />
          <div className="flex items-center justify-between font-mono text-[11px] text-muted-foreground">
            <span>
              {song.has_score ? "partition prête" : `${done}/${song.steps.length} étapes`}
            </span>
            {song.duration ? (
              <span className="flex items-center gap-1">
                <Clock className="size-3" />
                {formatTime(song.duration)}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </Link>
  );
}

/** Couverture générée (pour les entrées sans vignette, ex. la démo). */
function GeneratedCover({ seed }: { seed: string }) {
  const bars = coverBars(seed);
  return (
    <svg viewBox="0 0 100 56" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
      <rect width="100" height="56" fill="#100e0c" />
      {bars.map((b, i) => (
        <rect key={i} x={b.x} y={b.y} width="3.4" height={b.hgt} rx="1" fill={b.right ? "#e9b55a" : "#56c3c4"} opacity={0.85} />
      ))}
      <rect x="0" y="46" width="100" height="1.4" fill="#8e2a25" />
      {Array.from({ length: 25 }, (_, i) => (
        <rect key={i} x={i * 4} y="47.4" width="3.7" height="8.6" fill="#f3eee2" />
      ))}
    </svg>
  );
}

function coverBars(seed: string) {
  let h = 0;
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const bars: { x: number; y: number; hgt: number; right: boolean }[] = [];
  for (let i = 0; i < 22; i++) {
    h = (h * 1103515245 + 12345) >>> 0;
    bars.push({ x: i * 4.5 + 1, y: 8 + (h % 30), hgt: 6 + ((h >> 8) % 18), right: (h >> 4) % 3 !== 0 });
  }
  return bars;
}
