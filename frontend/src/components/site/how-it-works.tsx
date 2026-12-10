"use client";

import { useEffect, useState } from "react";

import { api, type PipelineStep } from "@/lib/api";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { SectionHeading } from "./section-heading";

export function HowItWorks() {
  const [steps, setSteps] = useState<PipelineStep[] | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    api
      .pipeline()
      .then(setSteps)
      .catch(() => setOffline(true));
  }, []);

  const implemented = steps?.filter((s) => s.implemented).length ?? 0;

  return (
    <section id="fonctionnement" className="scroll-mt-20">
      <SectionHeading
        kicker="Fonctionnement"
        title={
          <>
            De la vidéo à la partition,
            <br />
            <em className="text-primary">en {steps?.length ?? "quelques"} mouvements.</em>
          </>
        }
        aside={
          steps && (
            <div className="flex items-center gap-3 rounded-full border px-4 py-2 font-mono text-xs text-muted-foreground">
              <span className="text-foreground">{implemented}</span> / {steps.length} étapes opérationnelles
            </div>
          )
        }
      >
        Les tutoriels « notes qui tombent » contiennent déjà toute l&apos;information : chaque barre colorée est une note,
        sa longueur est sa durée, sa couleur dit quelle main la joue. Le backend regarde la vidéo comme toi — image par
        image — puis reconstruit la musique sous une forme que tu peux explorer librement.
      </SectionHeading>

      {offline ? (
        <p className="rounded-xl border border-dashed px-6 py-10 text-center text-sm text-muted-foreground">
          Les étapes s&apos;afficheront dès que le serveur d&apos;analyse répondra.
        </p>
      ) : !steps ? (
        <div className="grid gap-px overflow-hidden rounded-2xl border sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-44 rounded-none" />
          ))}
        </div>
      ) : (
        <ol className="grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((s, i) => (
            <li key={s.id} className="group relative flex flex-col gap-3 bg-background p-6 transition-colors hover:bg-card">
              <div className="flex items-center justify-between">
                <span
                  className={cn(
                    "font-serif text-5xl leading-none italic",
                    s.implemented ? "text-primary" : "text-foreground/25",
                  )}
                >
                  {String(i + 1).padStart(2, "0")}
                </span>
                <span
                  className={cn(
                    "rounded-full border px-2 py-0.5 font-mono text-[10px] tracking-wide uppercase",
                    s.implemented
                      ? "border-emerald-400/25 bg-emerald-400/10 text-emerald-300"
                      : "border-white/10 text-muted-foreground",
                  )}
                >
                  {s.implemented ? "opérationnel" : "à venir"}
                </span>
              </div>
              <h3 className="text-base font-medium">{s.label}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{s.description}</p>
              <span className="mt-auto font-mono text-[10px] text-muted-foreground/60">step: {s.id}</span>
            </li>
          ))}
          <li className="flex flex-col justify-between gap-4 bg-gradient-to-br from-primary/15 via-background to-background p-6">
            <span className="font-serif text-5xl leading-none text-foreground/80 italic">♪</span>
            <div>
              <h3 className="text-base font-medium">Et toi, tu joues.</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Ralentis, isole une main, reviens trois mesures en arrière — la partition t&apos;attend.
              </p>
            </div>
          </li>
        </ol>
      )}
    </section>
  );
}
