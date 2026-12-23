'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { BEATS, CHAPTERS, TAGS, type Beat, type Face } from './story';
import type { Quartier as Engine, AnchorName } from './engine';

/**
 * Le quartier : une ville en 3D, fixe derrière le texte. Le défilement suit
 * Lucie de rue en rue pendant que le soir tombe. Le bouton « Rayons X » montre
 * l'envers du même endroit (murs et sol transparents, textes techniques).
 *
 * Le texte est posé directement sur l'image, un temps à la fois (story.ts).
 * Il ne dépend pas du moteur three.js : tant que la 3D n'est pas prête, ou si
 * WebGL manque, il se lit sur le fond de page.
 */

/** Entre-temps, l'image reste seule : aucun temps actif. */
const beatAt = (s: number) => BEATS.findIndex((b) => s >= b.from && s < b.to);

function Words({ face, beat, active, tech, first }: { face: Face; beat: Beat; active: boolean; tech: boolean; first: boolean }) {
  const Title = first ? 'h1' : 'h2';
  const links = beat.cta?.[tech ? 'tech' : 'client'];
  return (
    <div
      aria-hidden={!active}
      className={`[grid-area:1/1] self-end transition-[opacity,transform] duration-500 ease-out motion-reduce:transition-none ${active ? 'opacity-100 translate-y-0 delay-150' : 'pointer-events-none opacity-0 translate-y-4'}`}
    >
      {beat.sms && !tech && (
        <p className="mb-5 w-fit max-w-[19rem] rounded-[20px] rounded-bl-[5px] bg-[#e9e4da] px-4 py-2.5 text-[15px] leading-snug text-[#1d1a16] shadow-[0_12px_40px_rgba(0,0,0,.35)]">
          <span className="sr-only">Le SMS de Lucie : </span>{beat.sms}
        </p>
      )}
      <Title
        className={`font-display font-semibold text-balance text-ink-50 ${beat.quiet ? 'text-3xl sm:text-4xl' : first ? 'text-[3.4rem] leading-[0.92] sm:text-7xl lg:text-[6.6rem]' : 'text-[2.35rem] leading-[0.98] sm:text-5xl lg:text-[4rem]'}`}
      >
        {face.title}
      </Title>
      {face.text && <p className={`mt-4 text-pretty leading-relaxed text-ink-100 ${first ? 'max-w-[33rem] text-base sm:text-xl' : 'max-w-[27rem] text-base sm:text-lg'}`}>{face.text}</p>}
      {face.proof && <p className="mt-3 max-w-[27rem] text-[15px] font-semibold text-signal-400">{face.proof}</p>}
      {links && (
        <div className="mt-7 flex flex-wrap gap-3">
          {links.map((c) => (
            <a
              key={c.label}
              href={c.href}
              tabIndex={active ? 0 : -1}
              className={`inline-flex min-h-[48px] items-center rounded-md px-6 text-[15px] font-semibold transition-colors ${c.main ? 'bg-signal-500 text-ink-950 hover:bg-signal-400' : 'border border-white/45 text-ink-50 hover:border-white'}`}
            >
              {c.label}
            </a>
          ))}
        </div>
      )}
      {beat.note && <p className="mt-6 max-w-[27rem] text-sm text-ink-300">{beat.note}</p>}
    </div>
  );
}

export default function Quartier() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chapterRefs = useRef<HTMLElement[]>([]);
  const tagRefs = useRef<HTMLButtonElement[]>([]);
  const dotRef = useRef<SVGGElement>(null);
  const planRef = useRef<SVGSVGElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [tech, setTech] = useState(false);
  const [beat, setBeat] = useState(0);
  const [chapter, setChapter] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    let disposed = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    import('./engine')
      .then(({ createQuartier }) => createQuartier({
        canvas,
        chapters: chapterRefs.current,
        sides: CHAPTERS.map((c) => c.side),
        tags: TAGS.map((t, i) => ({ el: tagRefs.current[i], at: t.at as AnchorName })),
        reduceMotion,
        dot: dotRef.current,
        plan: planRef.current,
      }))
      .then((engine) => {
        if (disposed) { engine.dispose(); return; }
        engineRef.current = engine;
        setState('ready');
      })
      .catch((err) => { console.error('Quartier :', err); if (!disposed) setState('failed'); });
    return () => { disposed = true; engineRef.current?.dispose(); engineRef.current = null; };
  }, []);

  useEffect(() => { engineRef.current?.setXray(tech); }, [tech, state]);

  // Position de lecture, en chapitres : le texte suit le défilement, avec ou sans la 3D.
  useEffect(() => {
    let raf = 0;
    const read = () => {
      raf = 0;
      const els = chapterRefs.current, y = window.scrollY + 1;
      let i = 0;
      els.forEach((el, k) => { if (el.offsetTop <= y) i = k; });
      const s = i + Math.min(0.999, Math.max(0, (y - els[i].offsetTop) / els[i].offsetHeight));
      const k = beatAt(s);
      setBeat(k);
      // lieu et côté suivent la phrase affichée : elle ne change pas de côté en cours de lecture
      if (k >= 0) setChapter(BEATS[k].chapter ?? Math.max(0, Math.floor(BEATS[k].from)));
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(read); };
    read();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', on); window.removeEventListener('resize', on); };
  }, []);

  const goTo = (s: number) => {
    const el = chapterRefs.current[Math.floor(s)];
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: el.offsetTop + (s % 1) * el.offsetHeight, behavior: reduce ? 'auto' : 'smooth' });
  };

  const right = CHAPTERS[chapter].side === 'right';
  const shown = beat >= 0;

  return (
    <div className="relative bg-page text-ink-50">
      <canvas ref={canvasRef} aria-hidden className={`fixed inset-0 h-full w-full transition-opacity duration-1000 ${state === 'ready' ? 'opacity-100' : 'opacity-0'}`} />

      {/* voiles : assombrissent l'image sous le texte seulement, et disparaissent avec lui */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-[5]">
        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-[#070b16]/60 to-transparent" />
        <div className={`absolute inset-0 transition-opacity duration-700 bg-[linear-gradient(to_top,rgba(7,11,22,.92),rgba(7,11,22,.72)_34%,transparent_66%)] sm:bg-[radial-gradient(ellipse_86%_120%_at_0%_100%,rgba(7,11,22,.9),rgba(7,11,22,.7)_44%,transparent_74%)] ${shown && !right && !BEATS[beat].quiet ? 'opacity-100' : 'opacity-0'}`} />
        <div className={`absolute inset-0 transition-opacity duration-700 bg-[linear-gradient(to_top,rgba(7,11,22,.92),rgba(7,11,22,.72)_34%,transparent_66%)] sm:bg-[radial-gradient(ellipse_86%_120%_at_100%_100%,rgba(7,11,22,.9),rgba(7,11,22,.7)_44%,transparent_74%)] ${shown && right && !BEATS[beat].quiet ? 'opacity-100' : 'opacity-0'}`} />
      </div>

      {/* barre */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-start justify-between gap-3 px-4 py-4 sm:px-8" style={{ paddingTop: 'max(16px, env(safe-area-inset-top))' }}>
        <Link href="/" className="pointer-events-auto font-display text-xl font-semibold leading-10">Valentin Marot</Link>
        <div className="pointer-events-auto flex flex-col items-end gap-3">
          <div className="flex items-center gap-2 sm:gap-5">
            <a href="/#contact" className="hidden text-[15px] font-semibold leading-10 hover:text-signal-400 sm:block">Me contacter</a>
            <button
              type="button"
              aria-pressed={tech}
              onClick={() => setTech(!tech)}
              className={`flex h-10 items-center gap-2.5 rounded-full border pl-2 pr-4 text-[15px] font-semibold backdrop-blur-md transition-colors ${tech ? 'border-signal-400 bg-signal-400 text-ink-950' : 'border-white/35 bg-[#070b16]/45 hover:border-white/70'}`}
            >
              <span aria-hidden className={`relative h-6 w-10 rounded-full transition-colors ${tech ? 'bg-ink-950/25' : 'bg-white/25'}`}>
                <span className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white transition-transform ${tech ? 'translate-x-4' : ''}`} />
              </span>
              Rayons X
            </button>
          </div>
          {/* plan du quartier : où est Lucie, et un accès direct à chaque lieu */}
          <nav aria-label="Plan du quartier" className="hidden w-[176px] sm:block">
            <p className="rounded-[5px] bg-card px-1 py-1 text-center font-display text-[17px] font-semibold leading-none shadow-lg">
              <span className="block rounded-[3px] border border-white/80 px-2 pb-1 pt-0.5">{CHAPTERS[chapter].where}</span>
            </p>
            <svg ref={planRef} viewBox="-34 -33 74 60" className="mt-2 w-full overflow-visible hover:!opacity-100 focus-within:!opacity-100 [filter:drop-shadow(0_1px_6px_rgba(0,0,0,.65))]">
              <g fill="none" stroke="rgba(255,255,255,.62)" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
                <rect x="-24" y="-16" width="44" height="32" rx="1.5" />
                <path d="M-2-16V16M-24 0H20" strokeOpacity=".5" />
              </g>
              {TAGS.map((t) => (
                <a
                  key={t.at} href={`#${t.at}`} aria-label={`${tech ? t.tech : t.client}, ${t.sub}`}
                  onClick={(e) => { e.preventDefault(); goTo(t.go); }}
                  className="group outline-none"
                >
                  <title>{tech ? t.tech : t.client}</title>
                  <circle cx={t.x} cy={t.z} r="5.5" fill="transparent" />
                  <rect x={t.x - 2.3} y={t.z - 2.3} width="4.6" height="4.6" rx=".8" strokeWidth="1" className="fill-white stroke-transparent transition-colors group-hover:fill-signal-400 group-focus-visible:stroke-signal-400 group-focus-visible:fill-signal-400" />
                </a>
              ))}
              <g ref={dotRef} transform="translate(-24 16)">
                <circle r="4.4" className="fill-signal-400/35" />
                <circle r="2.1" strokeWidth=".8" className="fill-signal-400 stroke-ink-950" />
              </g>
            </svg>
          </nav>
        </div>
      </header>

      {/* étiquettes posées sur les bâtiments, en vue d'ensemble (placées par le moteur) */}
      <div className="pointer-events-none fixed inset-0 z-20">
        {TAGS.map((t, i) => (
          <button
            key={t.at}
            ref={(el) => { if (el) tagRefs.current[i] = el; }}
            type="button"
            tabIndex={-1}
            onClick={() => goTo(t.go)}
            className={`absolute left-0 top-0 whitespace-nowrap rounded-md px-2.5 py-1 text-left text-sm font-semibold leading-tight text-ink-950 opacity-0 shadow-lg transition-colors ${tech ? 'bg-signal-400' : 'bg-signal-500'}`}
          >
            {tech ? t.tech : t.client}
            {/* épingle : une tige jusqu'au bâtiment, un point dessus ; le moteur règle sa hauteur (--lift)
                pour que les étiquettes de bâtiments voisins ne se recouvrent pas */}
            <span aria-hidden className="pointer-events-none absolute left-1/2 top-full w-px -translate-x-1/2 bg-white/85" style={{ height: 'var(--lift, 14px)' }} />
            <span aria-hidden className="pointer-events-none absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full border-2 border-white bg-signal-500 shadow" style={{ top: 'calc(100% + var(--lift, 14px) - 5px)' }} />
          </button>
        ))}
      </div>

      {/* le texte, un temps à la fois ; les sections vides donnent sa longueur au parcours */}
      <main className="relative z-10">
        <div className={`pointer-events-none fixed inset-0 grid items-end px-4 pb-[5svh] sm:px-8 sm:pb-[8svh] lg:px-14 ${right ? 'sm:justify-end' : ''}`}>
          <div className={`grid w-full ${beat === 0 ? 'sm:max-w-[46rem]' : 'sm:max-w-[30rem]'} [&_a]:pointer-events-auto`}>
            {BEATS.map((b, i) => (['client', 'tech'] as const).map((k) => (
              <Words key={`${i}${k}`} face={b[k]} beat={b} tech={k === 'tech'} first={i === 0} active={i === beat && (k === 'tech') === tech} />
            )))}
          </div>
        </div>
        {beat === 0 && (
          <p aria-live="polite" className="pointer-events-none fixed bottom-[8svh] right-8 hidden text-[15px] font-semibold text-ink-100 sm:block lg:right-14">
            {state === 'loading' ? 'Le quartier se construit…' : state === 'failed' ? "La 3D ne s'affiche pas sur cet appareil. Le récit continue sans elle." : 'Faites défiler pour la suivre'}
          </p>
        )}
        {CHAPTERS.map((c, i) => (
          <section key={i} aria-hidden ref={(el) => { if (el) chapterRefs.current[i] = el; }} style={{ height: `${c.vh}vh` }} />
        ))}
        <p className="absolute inset-x-0 bottom-0 px-4 pb-2 text-xs leading-snug text-white/70 sm:px-8 sm:text-right lg:px-14">
          Vêtements 3D des passants : Mindfront, Elvaerwyn, punkduck, culturalibre (CC BY 4.0, modifiés).{' '}
          <a href="/quartier/CREDITS.md" className="underline hover:text-white">Tous les crédits</a>
        </p>
      </main>
    </div>
  );
}
