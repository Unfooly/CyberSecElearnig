'use client';

import { useState } from 'react';
import { ArrowRight, Lightbulb } from '@/components/icons';
import Card from '@/components/ui/Card';
import { FOCUS_RING } from '@/components/ui/Button';

/**
 * Fakty statyczne, po stronie frontendu (D-340; jak dawny `DidYouKnowWidget` sprzed D-313 - brak endpointu i tabeli). Tylko zdania, które
 * da się obronić: liczby wyłącznie z przypisanym źródłem (w treści albo w komentarzu), reszta jakościowo - bez dawnych liczb bez źródła
 * („atak co 39 sekund”, „7,7 mln kont dziennie”). Nowy fakt z liczbą = źródło obok.
 */
export const FACTS: string[] = [
  // Verizon Data Breach Investigations Report 2024: „human element” w 68% naruszeń.
  'Według raportu Verizon (DBIR 2024) w ok. 2 na 3 naruszenia bezpieczeństwa zamieszany jest błąd albo decyzja człowieka - np. kliknięcie w link.',
  // Microsoft Security, 2019: MFA blokuje ponad 99,9% ataków na konta.
  'Według Microsoftu logowanie dwuskładnikowe (MFA) blokuje ponad 99,9% ataków na konta.',
  'Fałszywe domeny często różnią się od prawdziwych jedną literą albo cyfrą, np. „g00gle” zamiast „google”.',
  // Zestawienia NordPass „Top 200 most common passwords” - „123456” na szczycie w większości edycji.
  'Od lat w czołówce najpopularniejszych haseł jest „123456” (zestawienia NordPass).',
  'Każdy dodatkowy znak w haśle wydłuża jego łamanie wielokrotnie - długie hasło z kilku słów jest mocniejsze niż krótkie z symbolami.',
  'Wykradzione hasła są testowane automatycznie w wielu serwisach naraz („credential stuffing”) - dlatego każde konto potrzebuje innego hasła.',
  'Menedżer haseł pozwala mieć unikalne, silne hasło w każdym serwisie bez zapamiętywania ich wszystkich.',
  // Splunk SURGe, 2022: mediana ok. 43 min na zaszyfrowanie ~100 tys. plików przez popularne rodziny ransomware.
  'Badanie Splunk (2022): popularny ransomware szyfruje 100 tys. plików zwykle w mniej niż godzinę.',
  'Bank nigdy nie prosi przez telefon o hasło, kod BLIK ani instalację aplikacji - taka prośba to sygnał, żeby się rozłączyć.',
  'Kod QR też może prowadzić do fałszywej strony - przed zalogowaniem sprawdź adres, który otworzył.',
  'Szybkie zgłoszenie podejrzanego maila pozwala ostrzec innych, zanim ktoś kliknie.',
];

/**
 * Karta „Czy wiesz, że...?” w prawej kolumnie startu (D-340, druga makieta „Moduły”; przywrócone ciekawostki po D-313 na prośbę właściciela):
 * żarówka, licznik „N / M”, jedna ciekawostka, w stopce kropki (ozdobne - licznik jest w tekście) i „Następna ciekawostka →” (w kółko).
 */
export default function DidYouKnowCard() {
  const [index, setIndex] = useState(0);

  return (
    <Card className="p-5">
      <section aria-labelledby="did-you-know-heading">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-warning-soft text-warning-ink" aria-hidden="true">
            <Lightbulb size={18} strokeWidth={2.2} />
          </span>
          <h2 id="did-you-know-heading" className="flex-1 text-base font-semibold">
            Czy wiesz, że...?
          </h2>
          <span className="text-xs text-muted [font-variant-numeric:tabular-nums]">
            <span className="sr-only">Ciekawostka </span>
            ({index + 1} / {FACTS.length})
          </span>
        </div>

        {/* aria-live: po „Następna ciekawostka” czytnik odczyta nowy fakt. */}
        <p className="mt-3 text-sm leading-relaxed text-muted" aria-live="polite">
          {FACTS[index]}
        </p>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-border pt-3">
          <span className="flex flex-wrap gap-[3px]" aria-hidden="true">
            {FACTS.map((fact, dot) => (
              <span key={fact} className={`h-[5px] w-[5px] rounded-full ${dot === index ? 'bg-accent' : 'bg-border-strong'}`} />
            ))}
          </span>
          <button
            type="button"
            onClick={() => setIndex((current) => (current + 1) % FACTS.length)}
            className={`inline-flex min-h-11 shrink-0 items-center gap-1 rounded-lg text-sm font-medium text-accent-ink hover:underline ${FOCUS_RING}`}
          >
            Następna ciekawostka
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </div>
      </section>
    </Card>
  );
}
