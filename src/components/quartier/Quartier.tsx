'use client';

import { useEffect, useRef, useState } from 'react';
import { CHAPTERS, TAGS, type Face } from './story';
import type { Quartier as Engine, AnchorName } from './engine';

/**
 * Le quartier : une ville en 3D, fixe derrière le texte, que le défilement
 * parcourt de rue en rue. Le bouton « Rayons X » montre l'envers du même
 * endroit (murs et sol transparents, câbles, textes techniques).
 *
 * Le moteur three.js est chargé à la demande ; tant qu'il n'est pas prêt (ou
 * si WebGL manque), le texte reste lisible sur le fond de page.
 */

function FaceBlock({ face, visible, hero }: { face: Face; visible: boolean; hero?: boolean }) {
  return (
    <div
      aria-hidden={!visible}
      className={`[grid-area:1/1] transition-all duration-500 ${visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'}`}
    >
      {face.kicker && <p className="mb-2 font-semibold text-signal-400">{face.kicker}</p>}
      {hero ? (
        <h1 className="font-display text-[3.2rem] sm:text-7xl lg:text-[7rem] font-bold leading-[0.92] text-ink-50 text-balance [text-shadow:0_2px_30px_rgba(0,0,0,.45)]">
          {face.title}
        </h1>
      ) : (
        <h2 className="font-display text-[1.7rem] sm:text-4xl lg:text-[2.7rem] font-bold leading-[1.02] text-ink-50 text-balance">{face.title}</h2>
      )}
      <p className={`mt-3 text-ink-200 leading-relaxed ${hero ? 'text-lg sm:text-xl max-w-[30rem] [text-shadow:0_1px_16px_rgba(0,0,0,.6)]' : 'text-[0.95rem] sm:text-base'}`}>{face.text}</p>
      {face.facts && (
        <ul className="mt-4 hidden sm:flex flex-wrap gap-1.5">
          {face.facts.map((f) => (
            <li key={f} className="rounded-sm bg-white/10 px-2.5 py-1 text-[13px] font-semibold text-ink-50">{f}</li>
          ))}
        </ul>
      )}
      {face.cta && (
        <div className="mt-5 flex flex-wrap gap-2.5">
          {face.cta.map((c) => (
            <a
              key={c.label}
              href={c.href}
              tabIndex={visible ? 0 : -1}
              className={`inline-flex min-h-[46px] items-center rounded-md px-5 text-sm font-semibold ${c.main ? 'bg-signal-500 text-ink-950 hover:bg-signal-400' : 'border border-white/35 text-ink-50 hover:border-white/60'}`}
            >
              {c.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Hauteur de défilement de chaque chapitre : les bâtiments où l'on entre en
 * demandent davantage (arriver, entrer, regarder l'écran, ressortir). Le
 * trajet (`engine/path.ts`) est exprimé en chapitres, pas en pixels.
 */
const HEIGHTS = ['h-[170vh]', 'h-[260vh]', 'h-[340vh]', 'h-[340vh]', 'h-[360vh]', 'h-[420vh]', 'h-[280vh]', 'h-[200vh]'];

export default function Quartier() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chapterRefs = useRef<HTMLElement[]>([]);
  const tagRefs = useRef<HTMLButtonElement[]>([]);
  const engineRef = useRef<Engine | null>(null);
  const [tech, setTech] = useState(false);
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
        onChapter: setChapter,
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

  const goTo = (i: number) => {
    const el = chapterRefs.current[i];
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: el.offsetTop, behavior: reduce ? 'auto' : 'smooth' });
  };

  return (
    <div className="relative bg-page text-ink-50">
      <canvas ref={canvasRef} aria-hidden className={`fixed inset-0 h-full w-full transition-opacity duration-1000 ${state === 'ready' ? 'opacity-100' : 'opacity-0'}`} />

      {state === 'loading' && (
        <p className="fixed bottom-6 left-1/2 z-30 -translate-x-1/2 rounded-md bg-black/60 px-4 py-2 text-sm font-semibold text-ink-200">
          Construction du quartier…
        </p>
      )}

      {/* barre : où l'on est, et le point de vue */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex items-center justify-between gap-3 px-4 py-3 sm:px-6" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))' }}>
        <a href="/" className="pointer-events-auto font-display text-xl font-bold [text-shadow:0_1px_10px_rgba(0,0,0,.6)]">Valentin Marot</a>
        <div className="pointer-events-auto flex items-center gap-2.5">
          <span className="hidden sm:inline-block rounded-md border-[1.5px] border-white/60 bg-card/90 px-2.5 py-1 text-sm font-semibold">{CHAPTERS[chapter]?.where}</span>
          <div role="group" aria-label="Point de vue" className="flex gap-1 rounded-full border border-white/15 bg-black/60 p-1 backdrop-blur">
            {[{ v: false, l: 'Le quartier' }, { v: true, l: 'Rayons X' }].map((b) => (
              <button
                key={b.l}
                type="button"
                aria-pressed={tech === b.v}
                onClick={() => setTech(b.v)}
                className={`rounded-full px-3.5 py-2 text-sm font-semibold transition-colors ${tech === b.v ? (b.v ? 'bg-signal-400 text-ink-950' : 'bg-signal-500 text-ink-950') : 'text-ink-300 hover:text-ink-50'}`}
              >
                {b.l}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* étiquettes posées sur les bâtiments (placées par le moteur) */}
      <div className="pointer-events-none fixed inset-0 z-20">
        {TAGS.map((t, i) => (
          <button
            key={t.at}
            ref={(el) => { if (el) tagRefs.current[i] = el; }}
            type="button"
            tabIndex={-1}
            onClick={() => goTo(t.go)}
            className={`absolute left-0 top-0 whitespace-nowrap rounded-md px-2.5 py-1 text-left text-[13px] font-semibold leading-tight text-ink-950 opacity-0 shadow-lg transition-colors ${tech ? 'bg-signal-400' : 'bg-signal-500'}`}
          >
            {tech ? t.tech : t.client}
            <small className="hidden sm:block text-[11px] font-medium text-ink-700">{t.sub}</small>
            {/* épingle : une tige jusqu'au bâtiment, un point dessus ; le moteur règle sa hauteur (--lift)
                pour que les étiquettes de bâtiments voisins ne se recouvrent pas */}
            <span aria-hidden className="pointer-events-none absolute left-1/2 top-full w-px -translate-x-1/2 bg-white/85" style={{ height: 'var(--lift, 14px)' }} />
            <span aria-hidden className="pointer-events-none absolute left-1/2 h-2.5 w-2.5 -translate-x-1/2 rounded-full border-2 border-white bg-signal-500 shadow" style={{ top: 'calc(100% + var(--lift, 14px) - 5px)' }} />
          </button>
        ))}
      </div>

      {/* le texte : un chapitre par arrêt de la caméra */}
      <main className="relative z-10">
        {CHAPTERS.map((c, i) => (
          <section
            key={i}
            ref={(el) => { if (el) chapterRefs.current[i] = el; }}
            className={HEIGHTS[i] ?? 'h-[260vh]'}
          >
            <div
              className={`sticky top-0 flex h-[100svh] px-4 sm:px-8 ${i === 0 ? 'items-start pt-[14vh]' : 'items-end pb-[3vh] sm:items-center sm:pb-0'} ${c.side === 'right' ? 'sm:justify-end' : ''}`}
            >
              <div className={i === 0 ? 'grid w-full max-w-[40rem]' : 'grid w-full max-w-[26rem] rounded-xl border border-white/10 bg-black/70 p-4 backdrop-blur-md sm:p-6'}>
                <FaceBlock face={c.client} visible={!tech} hero={i === 0} />
                <FaceBlock face={c.tech} visible={tech} hero={i === 0} />
                {i === 0 && <p className="mt-5 font-semibold text-ink-300">Faites défiler pour entrer dans le quartier.</p>}
                {i === 0 && state === 'failed' && <p className="mt-3 text-signal-400">La 3D ne peut pas s&apos;afficher sur cet appareil ; le texte reste lisible.</p>}
              </div>
            </div>
          </section>
        ))}
      </main>
    </div>
  );
}
