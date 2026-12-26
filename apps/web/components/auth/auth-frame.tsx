import type { ReactNode } from 'react';

import { Logo } from '~/components/shell/logo';

const PEOPLE = [
  { x: 200, y: 60, tone: 'fill-night-team' },
  { x: 90, y: 180, tone: 'fill-night-faint' },
  { x: 310, y: 180, tone: 'fill-night-team' },
  { x: 40, y: 300, tone: 'fill-night-faint' },
  { x: 140, y: 300, tone: 'fill-night-faint' },
  { x: 260, y: 300, tone: 'fill-night-team' },
  { x: 380, y: 300, tone: 'fill-night-faint' },
];

const LABELS = [
  { x: 220, y: 64, text: 'Director' },
  { x: 330, y: 184, text: 'Manager' },
  { x: 286, y: 304, text: 'Owner' },
];

/** An organisation where one line of people is lit: the path a team file takes. */
function PathDrawing() {
  return (
    <svg viewBox="27 40 370 284" className="w-full max-w-xl" aria-hidden>
      <g fill="none" strokeWidth="1.5" className="stroke-night-faint/50">
        <path d="M200 60V120H90V180M90 180V240H40V300M90 240H140V300M310 240H380V300" />
      </g>
      <path d="M260 300V240H310V120H200V60" fill="none" strokeWidth="2.5" className="stroke-night-team" />
      {PEOPLE.map(({ x, y, tone }) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="13" className={tone} />
      ))}
      <circle cx="260" cy="300" r="18" fill="none" strokeWidth="1.5" className="stroke-night-team" />
      <path d="M310 194l-6 11h12zM200 74l-6 11h12z" className="fill-night-team" />
      <g className="fill-night-ink text-[11px]">
        {LABELS.map(({ x, y, text }) => (
          <text key={text} x={x} y={y}>
            {text}
          </text>
        ))}
      </g>
    </svg>
  );
}

export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh lg:grid-cols-[minmax(28rem,2fr)_3fr]">
      <div className="flex flex-col bg-surface px-6 py-8 sm:px-12">
        <div className="mx-auto w-full max-w-sm text-accent">
          <Logo />
        </div>
        <div className="mx-auto my-auto w-full max-w-sm py-10">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 mb-6 text-lg text-ink-soft">
            Ask your company&apos;s documents a question and see the page that answers it.
          </p>
          {children}
        </div>
      </div>
      <div className="flex flex-col items-center justify-center gap-12 bg-night p-16 text-night-ink max-lg:hidden">
        <PathDrawing />
        <p className="w-full max-w-xl text-2xl text-balance">
          A team file can be read by its owner and the people above them.
          <span className="mt-3 block text-lg text-night-faint">
            Answers use only the files that you can open.
          </span>
        </p>
      </div>
    </main>
  );
}
