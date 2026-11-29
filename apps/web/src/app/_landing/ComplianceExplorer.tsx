'use client';

import { useState } from 'react';
import { ClipboardCheck, ShieldCheck } from 'lucide-react';
import { DARK } from './layout-constants';

interface Framework {
  id: string;
  name: string;
  scope: string;
  kind: string;
  ref: string;
  title: string;
  asks: string;
  helps: string;
}

// Interaktywna siatka zgodności (D-226): kliknięcie karty pokazuje po lewej, czego wymaga przepis i jak pomaga Unfooly. Tylko przepisy i
// normy, które już opisujemy na stronie (NIS2, ISO 27001, RODO, ubezpieczenie) - bez obietnic zgodności, których platforma nie dowodzi.
const FRAMEWORKS: Framework[] = [
  {
    id: 'nis2',
    name: 'NIS2',
    scope: 'UE',
    kind: 'Dyrektywa',
    ref: 'Art. 20 i 21',
    title: 'Dyrektywa o bezpieczeństwie sieci i informacji',
    asks: 'Szkolenia z cyberbezpieczeństwa dla kadry zarządzającej i zachęta do regularnych szkoleń dla pracowników, w tym z podstawowej higieny cyfrowej.',
    helps: 'Kursy obowiązkowe z terminem dla całego zespołu i raport ukończenia z datami - do pokazania przy kontroli.',
  },
  {
    id: 'iso27001',
    name: 'ISO 27001',
    scope: 'Świat',
    kind: 'Norma',
    ref: 'A.6.3',
    title: 'Świadomość, edukacja i szkolenia',
    asks: 'Pracownicy znają politykę bezpieczeństwa i swoje obowiązki, a szkolenia są planowane, prowadzone i udokumentowane.',
    helps: 'Krótkie szkolenia z wynikiem i raportem według działów - dowód dla audytora bez list obecności w arkuszu.',
  },
  {
    id: 'rodo',
    name: 'RODO',
    scope: 'UE',
    kind: 'Rozporządzenie',
    ref: 'Art. 28 i 32',
    title: 'Ochrona danych osobowych',
    asks: 'Odpowiednie środki techniczne i organizacyjne - w praktyce także przeszkolenie osób, które przetwarzają dane - i umowa z każdym podmiotem przetwarzającym.',
    helps: 'Dane w UE, umowa powierzenia w standardzie, a szkolenia uczą, jak nie wydać danych oszustowi.',
  },
  {
    id: 'ubezpieczenie',
    name: 'Ubezpieczenie cyber',
    scope: 'Polisa',
    kind: 'Wniosek',
    ref: 'Ankieta',
    title: 'Wniosek o ubezpieczenie od ryzyk cybernetycznych',
    asks: 'Ubezpieczyciele pytają, czy pracownicy przechodzą szkolenia z phishingu i jak często.',
    helps: 'Raport ze szkoleń jako załącznik do wniosku - z liczbą przeszkolonych osób i datami.',
  },
];

export default function ComplianceExplorer() {
  const [activeId, setActiveId] = useState(FRAMEWORKS[0].id);
  const active = FRAMEWORKS.find((framework) => framework.id === activeId) ?? FRAMEWORKS[0];

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start">
      {/* Na telefonie karty nad opisem - wybór i jego skutek widać na jednym ekranie. */}
      <div className={`order-2 rounded-[20px] border ${DARK.border} ${DARK.surface} p-6 lg:order-1`} aria-live="polite">
        <div className="mb-5 flex justify-center" aria-hidden="true">
          <span className="flex h-24 w-24 items-center justify-center rounded-full border border-accent/40 bg-accent/10 shadow-[0_0_60px_-10px_rgba(108,92,231,.6)]">
            <ShieldCheck size={40} strokeWidth={1.6} className="text-[#B8AEFF]" />
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`text-xs font-bold uppercase tracking-[0.08em] ${DARK.muted}`}>
            {active.scope} · {active.kind}
          </span>
          <span className="rounded-full border border-white/15 px-2.5 py-0.5 text-xs font-bold text-white">{active.ref}</span>
        </div>
        <h3 className="mt-2 text-xl font-bold leading-snug text-white">{active.title}</h3>
        <dl className="mt-5 space-y-4 text-[15px]">
          <div>
            <dt className={`text-xs font-bold uppercase tracking-[0.08em] ${DARK.muted}`}>Czego wymaga</dt>
            <dd className="mt-1 text-white">{active.asks}</dd>
          </div>
          <div>
            <dt className={`flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.08em] ${DARK.accentText}`}>
              <ClipboardCheck size={14} aria-hidden="true" /> Jak pomaga Unfooly
            </dt>
            <dd className="mt-1 text-white">{active.helps}</dd>
          </div>
        </dl>
      </div>

      <div className="order-1 grid grid-cols-2 gap-3 lg:order-2" role="group" aria-label="Przepisy i normy">
        {FRAMEWORKS.map((framework) => {
          const selected = framework.id === activeId;
          return (
            <button
              key={framework.id}
              type="button"
              aria-pressed={selected}
              onClick={() => setActiveId(framework.id)}
              className={`flex min-h-[120px] flex-col justify-between rounded-2xl border p-4 text-left transition-colors duration-fast focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B8AEFF] ${
                selected ? 'border-accent bg-accent/15' : `${DARK.border} ${DARK.surface} hover:border-white/30`
              }`}
            >
              <span className={`self-start rounded-md px-2 py-0.5 text-[11px] font-bold ${selected ? 'bg-accent text-white' : 'bg-white/10 text-[#A8AFC2]'}`}>
                {framework.scope}
              </span>
              <span>
                <span className="block text-lg font-bold text-white">{framework.name}</span>
                <span className={`block text-sm ${DARK.muted}`}>{framework.kind}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
