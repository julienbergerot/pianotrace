import Link from "next/link";
import { ArrowDown, ArrowRight, Gauge, Hand, Map, Play, FolderTree } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { DEMO_SONG_ID } from "@/lib/api";
import { HeroRoll } from "@/components/site/hero-roll";
import { HowItWorks } from "@/components/site/how-it-works";
import { Library } from "@/components/site/library";
import { Logo } from "@/components/site/logo";
import { NewSong } from "@/components/site/new-song";
import { SectionHeading } from "@/components/site/section-heading";
import { SiteHeader } from "@/components/site/site-header";

export default function Home() {
  return (
    <div className="page-atmosphere relative min-h-screen">
      <SiteHeader />

      <main className="mx-auto flex max-w-6xl flex-col gap-32 px-5 pb-24">
        <Hero />
        <HowItWorks />
        <Features />
        <Library />
        <NewSong />
      </main>

      <Footer />
    </div>
  );
}

function Hero() {
  return (
    <section className="relative grid items-center gap-12 pt-14 lg:min-h-[calc(100vh-4rem)] lg:grid-cols-[1.05fr_1fr] lg:pt-0">
      <div className="rise-in">
        <p className="mb-6 inline-flex items-center gap-2 rounded-full border bg-card/50 px-3 py-1 font-mono text-[11px] tracking-[0.14em] text-muted-foreground uppercase">
          <span className="size-1.5 rounded-full bg-primary" />
          Atelier personnel · piano
        </p>
        <h1 className="font-serif text-[clamp(3rem,7vw,5.6rem)] leading-[0.95] tracking-tight text-balance">
          Des vidéos de piano, <em className="text-primary">réécrites</em> en partitions vivantes.
        </h1>
        <p className="mt-7 max-w-xl text-lg leading-relaxed text-muted-foreground">
          Colle un lien YouTube. PianoTrace télécharge la vidéo, lit le clavier image par image, retrouve chaque note,
          son rythme et la main qui la joue — puis te rend une partition que tu peux ralentir, rembobiner et parcourir à
          ta guise.
        </p>
        <div className="mt-9 flex flex-wrap items-center gap-3">
          <Button asChild size="lg" className="shadow-[0_10px_40px_-12px] shadow-primary/70">
            <a href="#nouvelle">
              Importer une vidéo <ArrowRight />
            </a>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href="#bibliotheque">Ma bibliothèque</a>
          </Button>
          <Button asChild variant="link" className="text-muted-foreground hover:text-foreground">
            <Link href={`/songs/${DEMO_SONG_ID}`}>
              <Play className="size-3.5" /> Ouvrir la démo
            </Link>
          </Button>
        </div>
        <dl className="mt-14 grid max-w-md grid-cols-3 gap-6 border-t pt-6">
          {[
            ["7", "étapes de traitement"],
            ["88", "touches suivies"],
            ["0", "base de données"],
          ].map(([n, l]) => (
            <div key={l}>
              <dt className="font-serif text-4xl leading-none">{n}</dt>
              <dd className="mt-1.5 text-xs text-muted-foreground">{l}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="rise-in relative [animation-delay:150ms]">
        <div className="absolute -inset-10 rounded-[3rem] bg-[radial-gradient(closest-side,oklch(0.82_0.12_78/0.18),transparent)] blur-2xl" />
        <div className="grain relative overflow-hidden rounded-2xl border border-white/10 bg-[#100e0c] shadow-[0_40px_120px_-40px_rgba(0,0,0,0.9)]">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2.5">
            <div className="flex gap-1.5">
              <span className="size-2.5 rounded-full bg-white/10" />
              <span className="size-2.5 rounded-full bg-white/10" />
              <span className="size-2.5 rounded-full bg-white/10" />
            </div>
            <span className="font-mono text-[11px] text-ivory/50">Für Elise · reconstruction</span>
            <div className="flex items-center gap-3 font-mono text-[10px] text-ivory/50">
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-hand-left" /> MG
              </span>
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full bg-hand-right" /> MD
              </span>
            </div>
          </div>
          <div className="relative aspect-[4/3.6]">
            <HeroRoll />
          </div>
        </div>
      </div>

      <a
        href="#fonctionnement"
        className="absolute bottom-8 left-1/2 hidden -translate-x-1/2 items-center gap-2 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground lg:flex"
      >
        <ArrowDown className="size-3.5 animate-bounce" /> découvrir
      </a>
    </section>
  );
}

function Features() {
  const items = [
    {
      icon: Map,
      title: "Le temps devient une carte",
      text: "Toute la partition tient sur une frise. Clique sur un passage, tu y es — fini de chercher la bonne seconde dans la vidéo.",
    },
    {
      icon: Gauge,
      title: "Ralentir sans rien abîmer",
      text: "De 25 % à 150 % de la vitesse. Chaque note est rejouée sur un vrai piano échantillonné, donc aucune distorsion quand tu travailles lentement.",
    },
    {
      icon: Hand,
      title: "Une main à la fois",
      text: "Main gauche en bleu-vert, main droite en laiton. Masque-en une : elle se tait aussi, à toi de la jouer.",
    },
    {
      icon: FolderTree,
      title: "Tout reste chez toi",
      text: "Un dossier par vidéo, des fichiers JSON lisibles. Tu peux tout inspecter, supprimer, relancer étape par étape.",
    },
  ];
  return (
    <section>
      <SectionHeading kicker="Ce que tu obtiens" title={<>Pas une vidéo de plus — <em className="text-primary">un instrument d&apos;étude.</em></>} />
      <div className="grid gap-5 sm:grid-cols-2">
        {items.map(({ icon: Icon, title, text }) => (
          <div
            key={title}
            className="group relative overflow-hidden rounded-2xl border bg-card/50 p-7 transition-colors hover:bg-card"
          >
            <div className="mb-5 flex size-11 items-center justify-center rounded-xl border bg-background text-primary transition-transform group-hover:-rotate-6">
              <Icon className="size-5" />
            </div>
            <h3 className="font-serif text-2xl">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-5 py-10 text-sm text-muted-foreground sm:flex-row sm:items-center">
        <div className="flex items-center gap-2.5">
          <Logo className="size-6" />
          <span className="font-serif text-lg text-foreground">PianoTrace</span>
          <Separator orientation="vertical" className="mx-2 h-4" />
          <span>Un atelier pour un seul pianiste.</span>
        </div>
        <span className="font-mono text-xs">Next.js · FastAPI · beaucoup de touches blanches</span>
      </div>
    </footer>
  );
}
