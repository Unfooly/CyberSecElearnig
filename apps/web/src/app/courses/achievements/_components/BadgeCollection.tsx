'use client';

import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Pin } from '@/components/icons';
import Card from '@/components/ui/Card';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { formatDateLong } from '@/lib/datetime';
import { MAX_PINNED, RANK_LABELS, achievementImage, type AchievementRank, type Badge } from '@/lib/gamification-types';

export const SECRET_TEXT = 'To osiągnięcie jest tajne. Szukaj uważnie.';

/** Komunikat przypinania; `code` - odznaka, której zapis się nie udał (null = limit, tylko w otwartym panelu). */
export interface PinMessage {
  code: string | null;
  text: string;
}

/** Grupy jak na makiecie: kamienie milowe, rzadkie, legendarne, tajne; odznaka bez rangi - na końcu „Pozostałe”. */
const GROUPS: { rank: AchievementRank | null; label: string }[] = [
  { rank: 'MILESTONE', label: 'Kamienie milowe' },
  { rank: 'RARE', label: 'Rzadkie' },
  { rank: 'LEGENDARY', label: 'Legendarne' },
  { rank: 'SECRET', label: 'Tajne' },
  { rank: null, label: 'Pozostałe' },
];

/** Nazwa odznaki dla ludzi: tajna niezdobyta - „Tajne osiągnięcie”, bez nazwy i opisu (B-155/D-156). */
export function badgeName(badge: Badge): string {
  return badge.hidden && !badge.isUnlocked ? 'Tajne osiągnięcie' : (badge.title ?? '');
}

// Kolumna „Odznaki” wg makiety „osiągnięcia” (D-308): „Odznaki X z Y” i grupy wg rangi z licznikami; przypięte z pinezką, niezdobyte
// wyszarzone, tajne niezdobyte jako „Tajne osiągnięcie”. Klik w odznakę otwiera panel: grafika, nazwa, opis, data albo warunek, „Przypnij”
// / „Odepnij” i kolejność przypiętych przyciskami (limit 3 - komunikat przy próbie czwartej). Zapis i limit - w AchievementsProfile.
export default function BadgeCollection({
  badges,
  pinned,
  saving,
  message,
  onTogglePin,
  onMove,
  onClearPanelMessage,
  onDismissMessage,
}: {
  badges: Badge[];
  pinned: string[];
  saving: boolean;
  message: PinMessage | null;
  onTogglePin: (code: string) => void;
  onMove: (from: number, to: number) => void;
  /** Przy otwarciu i zamknięciu panelu: czyści komunikat tego panelu (limit, błąd tej odznaki), błąd innej odznaki zostawia w karcie. */
  onClearPanelMessage: (openCode: string | null) => void;
  /** „Zamknij komunikat” w karcie odznak. */
  onDismissMessage: () => void;
}) {
  const [openCode, setOpenCodeState] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const setOpenCode = (code: string | null) => {
    onClearPanelMessage(openCode);
    setOpenCodeState(code);
  };
  const open = badges.find((badge) => badge.code === openCode) ?? null;
  const unlocked = badges.filter((badge) => badge.isUnlocked).length;
  // Komunikat panelu: limit albo błąd odznaki z tego panelu. Każdy inny (zapis skończony po zamknięciu panelu albo przy panelu INNEJ
  // odznaki) idzie do karty - nie znika bez śladu i nie wygląda jak błąd odznaki, którą akurat oglądasz. Otwarcie panelu odznaki z błędem
  // w karcie przenosi komunikat do panelu (był już widoczny), a zamknięcie panelu go czyści.
  const inPanel = message !== null && open !== null && (message.code === null || message.code === open.code);
  const inCard = message !== null && !inPanel && message.code !== null;

  return (
    <Card className="p-6">
      <section aria-labelledby="badges-heading">
        <h2 ref={headingRef} tabIndex={-1} id="badges-heading" className="focus:outline-none flex items-baseline justify-between gap-3 text-lg font-bold tracking-[-0.01em]">
          Odznaki
          <span className="text-sm font-semibold text-muted [font-variant-numeric:tabular-nums]" data-testid="achievements-counter">
            {unlocked} z {badges.length}
          </span>
        </h2>
        {inCard && (
          <div className="mt-4 flex items-start justify-between gap-3 rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink" data-testid="pin-message-inline">
            <p role="alert">{message.text}</p>
            <button
              type="button"
              aria-label="Zamknij komunikat"
              onClick={() => {
                onDismissMessage();
                // Przycisk znika - fokus na nagłówek karty, nie na <body>.
                headingRef.current?.focus();
              }}
              className="shrink-0 rounded underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
            >
              Zamknij
            </button>
          </div>
        )}
        {badges.length === 0 && <p className="mt-4 text-sm text-muted">Brak osiągnięć do wyświetlenia.</p>}
        {GROUPS.map((group) => {
          const inGroup = badges.filter((badge) => (badge.rank ?? null) === group.rank);
          if (inGroup.length === 0) return null;
          const headingId = `badges-${group.rank ?? 'other'}`;
          return (
            <section key={headingId} aria-labelledby={headingId} className="mt-5 border-t border-border pt-5 first-of-type:border-t-0 first-of-type:pt-0">
              <h3 id={headingId} className="mb-3 flex items-baseline justify-between gap-3 font-bold">
                {group.label}
                <span className="text-sm font-semibold text-muted [font-variant-numeric:tabular-nums]">
                  {inGroup.filter((badge) => badge.isUnlocked).length} z {inGroup.length}
                </span>
              </h3>
              <ul className="grid grid-cols-3 gap-x-2 gap-y-4">
                {inGroup.map((badge) => {
                  const image = achievementImage(badge.icon);
                  const isPinned = pinned.includes(badge.code);
                  const name = badgeName(badge);
                  return (
                    <li key={badge.code}>
                      <button
                        type="button"
                        onClick={() => setOpenCode(badge.code)}
                        aria-haspopup="dialog"
                        aria-label={`${name}${badge.isUnlocked ? '' : ', niezdobyte'}${isPinned ? ', przypięte' : ''}`}
                        data-testid="achievement-card"
                        data-code={badge.code}
                        data-unlocked={badge.isUnlocked}
                        className="flex w-full flex-col items-center gap-1.5 rounded-xl p-1.5 text-center hover:bg-paper focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      >
                        <span className="relative block h-14 w-14">
                          {image ? (
                            // eslint-disable-next-line @next/next/no-img-element -- statyczna grafika z public/achievements (D-261)
                            <img
                              src={image}
                              alt=""
                              data-testid="achievement-image"
                              className={`h-full w-full object-contain ${badge.isUnlocked ? '' : 'opacity-60'} ${badge.isUnlocked || badge.hidden ? '' : 'grayscale'}`}
                            />
                          ) : (
                            <span className="block h-full w-full rounded-full bg-paper" />
                          )}
                          {isPinned && (
                            <span
                              aria-hidden="true"
                              data-testid="achievement-pin-mark"
                              className="absolute -right-1 -top-1 grid h-5 w-5 place-items-center rounded-full bg-accent-solid text-white"
                            >
                              <Pin size={11} strokeWidth={2.5} />
                            </span>
                          )}
                        </span>
                        <span className={`text-[13px] leading-tight ${badge.isUnlocked ? 'text-ink' : 'text-muted'}`}>{name}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </section>

      {open && (
        <BadgeDialog
          badge={open}
          pinned={pinned}
          saving={saving}
          message={inPanel ? message.text : null}
          onClose={() => setOpenCode(null)}
          onTogglePin={onTogglePin}
          onMove={onMove}
        />
      )}
    </Card>
  );
}

function BadgeDialog({
  badge,
  pinned,
  saving,
  message,
  onClose,
  onTogglePin,
  onMove,
}: {
  badge: Badge;
  pinned: string[];
  saving: boolean;
  message: string | null;
  onClose: () => void;
  onTogglePin: (code: string) => void;
  onMove: (from: number, to: number) => void;
}) {
  const image = achievementImage(badge.icon);
  const secretLocked = badge.hidden && !badge.isUnlocked;
  const position = pinned.indexOf(badge.code);
  const isPinned = position >= 0;
  const status = badge.isUnlocked
    ? badge.unlockedAt
      ? `Zdobyto ${formatDateLong(badge.unlockedAt)}`
      : 'Zdobyta'
    : secretLocked
      ? SECRET_TEXT
      : (badge.conditionText ?? '');

  return (
    <Modal labelledBy="badge-dialog-title" describedBy="badge-dialog-status" onClose={onClose} layout="center" panelClassName="sm:max-w-sm" closeOnBackdrop>
      <div className="flex flex-col items-center gap-3 text-center" data-testid="badge-dialog">
        {image && (
          // eslint-disable-next-line @next/next/no-img-element -- statyczna grafika z public/achievements (D-261)
          <img src={image} alt="" className={`h-28 w-28 object-contain ${badge.isUnlocked || badge.hidden ? '' : 'opacity-60 grayscale'}`} />
        )}
        <div>
          {badge.rank && <p className="text-xs font-bold uppercase tracking-[0.1em] text-muted">{RANK_LABELS[badge.rank]}</p>}
          <h2 id="badge-dialog-title" className="mt-1 text-xl font-extrabold leading-tight">
            {badgeName(badge)}
          </h2>
        </div>
        {!secretLocked && badge.description && <p className="text-[15px]">{badge.description}</p>}
        <p id="badge-dialog-status" className="text-sm font-semibold text-muted">
          {status}
        </p>
        {isPinned && (
          <p className="text-sm text-muted [font-variant-numeric:tabular-nums]">
            Przypięta: pozycja {position + 1} z {pinned.length}
          </p>
        )}
        {message && (
          <p role="alert" className="w-full rounded-btn bg-danger-soft px-3 py-2 text-sm font-semibold text-danger-ink" data-testid="pin-message">
            {message}
          </p>
        )}
        <div className="mt-2 flex w-full flex-wrap items-center justify-center gap-2">
          {isPinned && pinned.length > 1 && (
            <>
              {/* Skraj listy: aria-disabled zamiast disabled - natywne disabled zabrałoby fokus z przycisku po przesunięciu (fokus
                  wypadłby poza panel). Pozycji poza listą nie zapisze strażnik w AchievementsProfile.move. */}
              <Button
                variant="ghost"
                className="aria-disabled:opacity-50"
                aria-label={`Przesuń ${badge.title ?? ''} wcześniej`}
                aria-disabled={saving || position === 0 || undefined}
                onClick={() => onMove(position, position - 1)}
              >
                <ArrowLeft aria-hidden="true" size={16} />
              </Button>
              <Button
                variant="ghost"
                className="aria-disabled:opacity-50"
                aria-label={`Przesuń ${badge.title ?? ''} dalej`}
                aria-disabled={saving || position === pinned.length - 1 || undefined}
                onClick={() => onMove(position, position + 1)}
              >
                <ArrowRight aria-hidden="true" size={16} />
              </Button>
            </>
          )}
          {badge.isUnlocked && (
            <Button
              variant={isPinned ? 'secondary' : 'primary'}
              className="aria-disabled:opacity-50"
              aria-disabled={saving || undefined}
              onClick={() => onTogglePin(badge.code)}
              data-testid="achievement-pin"
            >
              {isPinned ? 'Odepnij' : 'Przypnij'}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Zamknij
          </Button>
        </div>
        {badge.isUnlocked && !isPinned && (
          <p className="text-xs text-muted">Przypięte (maks. {MAX_PINNED}) widać przy Twoim imieniu w rankingu i na karcie poziomu.</p>
        )}
      </div>
    </Modal>
  );
}
