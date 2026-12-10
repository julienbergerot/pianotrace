import type { ReactNode } from "react";

export function SectionHeading({
  kicker,
  title,
  children,
  aside,
}: {
  kicker: string;
  title: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="mb-10 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="max-w-2xl">
        <p className="mb-3 flex items-center gap-2 font-mono text-[11px] tracking-[0.18em] text-primary uppercase">
          <span className="h-px w-6 bg-primary/60" />
          {kicker}
        </p>
        <h2 className="font-serif text-4xl leading-[1.05] tracking-tight text-balance sm:text-5xl">{title}</h2>
        {children && <p className="mt-4 text-base leading-relaxed text-muted-foreground">{children}</p>}
      </div>
      {aside}
    </div>
  );
}
