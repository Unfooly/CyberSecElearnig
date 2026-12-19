import Link from 'next/link';
import type { ReactNode } from 'react';
import Card from '@/components/ui/Card';
import PageHeader from '@/components/ui/PageHeader';
import { FOCUS_RING } from '@/components/ui/Button';
import { formatDateLong, formatDateShort } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import { formatPercent, visibilityDelayNote } from '@/lib/dashboard-format';
import type { DashboardEvidence, EvidenceCampaign } from '@/lib/dashboard-standing-types';
import EvidenceLogo from './EvidenceLogo';
import PeriodSwitch from './PeriodSwitch';
import PrintButton from './PrintButton';
import { EVIDENCE_DISCLAIMER, MANAGEMENT_EVIDENCE_NOTE, SAME_SCOPE_NOTE } from './compliance-copy';
// Pakiet dowodów szkoleń (D-240) - widok bez pobierania danych (strona /dashboard/evidence i podgląd /dev/evidence-harness). Sekcje:
// nagłówek (organizacja, data, okres, zakres, zastrzeżenie), ukończenia szkoleń (osoba, dział, kurs, data), symulacje phishingu (tylko
// agregaty kampanii od progu dostarczonych), ścieżki i certyfikaty (liczby), ścieżka NIS2 dla zarządu (kierownictwo imiennie, D-241). Bez
// wyników quizów (D-238). Wydruk jasny (@media print).

const rateText = (value: number | null) => (value === null ? '-' : formatPercent(value));

function Section({ id, title, description, children }: { id: string; title: string; description: ReactNode; children: ReactNode }) {
  return (
    <Card role="region" aria-labelledby={id} className="flex min-w-0 flex-col gap-3 p-5 sm:p-6 print:break-inside-auto print:shadow-none">
      <div>
        <h2 id={id} className="text-lg font-bold tracking-[-0.01em]">
          {title}
        </h2>
        <p className="text-xs text-muted">{description}</p>
      </div>
      {children}
    </Card>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-btn border border-dashed border-border bg-raised p-5 text-sm text-muted">{children}</p>;
}

const TH = 'whitespace-nowrap px-3 py-2 text-left text-[13px] font-medium text-muted';
const TD = 'px-3 py-2 align-top';

/** `numericFrom` - od tej kolumny liczby (wyrównane do prawej). */
function Table({ label, head, numericFrom = head.length, children }: { label: string; head: string[]; numericFrom?: number; children: ReactNode }) {
  return (
    // Na telefonie tabela przewija się w karcie, nie cała strona; kontener przewijany jest osiągalny klawiaturą (WCAG 2.1.1).
    <div role="group" aria-label={`${label} - tabela przewijana`} tabIndex={0} className={`-mx-1 overflow-x-auto rounded print:overflow-visible ${FOCUS_RING}`}>
      <table className="w-full min-w-[36rem] border-collapse text-sm" aria-label={label}>
        <thead>
          <tr className="border-b border-border">
            {head.map((cell, index) => (
              <th key={cell} scope="col" className={`${TH} ${index >= numericFrom ? 'text-right' : ''}`}>
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">{children}</tbody>
      </table>
    </div>
  );
}

function CampaignRow({ campaign, timezone, minDelivered }: { campaign: EvidenceCampaign; timezone: string; minDelivered: number }) {
  const hidden = campaign.delivered === null;
  return (
    <tr>
      <td className={`${TD} font-semibold`}>{campaign.name}</td>
      <td className={`${TD} whitespace-nowrap text-ink-2`}>
        {formatDateShort(campaign.windowStart, timezone)} - {formatDateShort(campaign.windowEnd, timezone)}
      </td>
      {hidden ? (
        <td className={`${TD} text-right text-muted`} colSpan={4}>
          poniżej {minDelivered} dostarczonych wiadomości - bez wyników
        </td>
      ) : (
        <>
          <td className={`${TD} text-right [font-variant-numeric:tabular-nums]`}>{campaign.delivered}</td>
          <td className={`${TD} text-right [font-variant-numeric:tabular-nums]`}>{rateText(campaign.clickRate)}</td>
          <td className={`${TD} text-right [font-variant-numeric:tabular-nums]`}>{rateText(campaign.submitRate)}</td>
          <td className={`${TD} text-right [font-variant-numeric:tabular-nums]`}>{rateText(campaign.reportRate)}</td>
        </>
      )}
    </tr>
  );
}

export default function EvidenceView({ evidence, logoHash = null }: { evidence: DashboardEvidence; /** Własne logo organizacji (D-358); null = sama nazwa. */ logoHash?: string | null }) {
  const tz = evidence.timezone;
  const { coverage, completions, campaigns, paths } = evidence;
  const delay = visibilityDelayNote(evidence.visibilityDelayMinutes);
  return (
    <>
      <PageHeader
        title="Pakiet dowodów szkoleń"
        actions={
          <>
            <Link href="/dashboard" className={`inline-flex min-h-11 items-center rounded text-sm font-semibold text-accent-ink hover:underline print:hidden ${FOCUS_RING}`}>
              ← Dashboard
            </Link>
            <PeriodSwitch value={evidence.periodDays} basePath="/dashboard/evidence" />
            <PrintButton />
          </>
        }
      />

      <div className="flex flex-col gap-4 sm:gap-5">
        <Card role="region" aria-labelledby="evidence-org" className="flex min-w-0 flex-col gap-3 p-5 sm:p-6 print:shadow-none">
          <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
            {logoHash && <EvidenceLogo hash={logoHash} />}
            <h2 id="evidence-org" className="min-w-0 break-words text-xl font-extrabold">
              {evidence.organizationName}
            </h2>
          </div>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_minmax(0,1fr)]">
            <dt className="text-muted">Data sporządzenia</dt>
            <dd className="font-semibold">{formatDateLong(evidence.generatedAt, tz)}</dd>
            <dt className="text-muted">Okres</dt>
            <dd className="font-semibold">
              {formatDateLong(evidence.from, tz)} - {formatDateLong(evidence.generatedAt, tz)}
            </dd>
            <dt className="text-muted">Zakres</dt>
            <dd>
              {coverage.scopePeople} {plural(coverage.scopePeople, 'aktywna osoba', 'aktywne osoby', 'aktywnych osób')} (bez kont operatorów platformy).{' '}
              {coverage.rate === null
                ? ''
                : `Wszystkie obowiązkowe szkolenia ukończyło ${coverage.covered} ${plural(coverage.covered, 'osoba', 'osoby', 'osób')} (${coverage.rate}%); osoba bez obowiązkowego szkolenia nie jest liczona jako przeszkolona. `}
              {SAME_SCOPE_NOTE}
            </dd>
          </dl>
          <p className="rounded-btn border border-border bg-raised p-3 text-sm text-ink-2">{EVIDENCE_DISCLAIMER}</p>
        </Card>

        <Section
          id="evidence-completions"
          title="Ukończenia szkoleń"
          description={`Ukończone szkolenia w okresie (obowiązkowe i dobrowolne, także konta nieaktywne i wcześniejsze podejścia), od najnowszych ·${completions.total} ${plural(completions.total, 'ukończenie', 'ukończenia', 'ukończeń')}`}
        >
          {completions.rows.length === 0 ? (
            <Empty>Brak ukończonych szkoleń w tym okresie. Pojawią się tu, gdy pracownicy ukończą przypisane szkolenia.</Empty>
          ) : (
            <Table label="Ukończenia szkoleń" head={['Osoba', 'Dział', 'Szkolenie', 'Data ukończenia']}>
              {completions.rows.map((row, index) => (
                <tr key={`${row.completedAt}-${index}`}>
                  <td className={`${TD} font-semibold`}>{row.name}</td>
                  <td className={`${TD} text-ink-2`}>{row.departmentName ?? 'Bez działu'}</td>
                  <td className={TD}>{row.courseTitle}</td>
                  <td className={`${TD} whitespace-nowrap [font-variant-numeric:tabular-nums]`}>{formatDateShort(row.completedAt, tz)}</td>
                </tr>
              ))}
            </Table>
          )}
          {completions.truncated && (
            <p role="note" className="text-xs text-warning-ink">
              Lista skrócona: pokazujemy {completions.limit} najnowszych z {completions.total} ukończeń. Wybierz krótszy okres, żeby zobaczyć pełną listę.
            </p>
          )}
        </Section>

        <Section
          id="evidence-campaigns"
          title="Symulacje phishingu"
          description={`Kampanie rozpoczęte w okresie, z co najmniej jedną dostarczoną wiadomością - tylko wyniki zbiorcze, od ${campaigns.minDelivered} dostarczonych${delay ? ` · ${delay}` : ''}`}
        >
          {campaigns.rows.length === 0 ? (
            <Empty>Brak kampanii phishingowych w tym okresie. Pojawią się tu po pierwszej wysłanej symulacji.</Empty>
          ) : (
            <Table label="Symulacje phishingu" head={['Kampania', 'Okno wysyłki', 'Dostarczone', 'Kliknięcia', 'Wpisane dane', 'Zgłoszenia']} numericFrom={2}>
              {campaigns.rows.map((campaign) => (
                <CampaignRow key={campaign.campaignId} campaign={campaign} timezone={tz} minDelivered={campaigns.minDelivered} />
              ))}
            </Table>
          )}
        </Section>

        <Section id="evidence-paths" title="Ścieżki szkoleń i certyfikaty" description="Stan na dziś: zapisane osoby i ważne certyfikaty ukończenia ścieżki">
          {paths.length === 0 ? (
            <Empty>Brak ścieżek szkoleń. Pojawią się tu po utworzeniu ścieżki i zapisaniu na nią osób.</Empty>
          ) : (
            <Table label="Ścieżki szkoleń i certyfikaty" head={['Ścieżka', 'Zapisane osoby', 'Ważne certyfikaty']} numericFrom={1}>
              {paths.map((path) => (
                <tr key={path.pathId}>
                  <td className={`${TD} font-semibold`}>{path.name}</td>
                  <td className={`${TD} text-right [font-variant-numeric:tabular-nums]`}>{path.enrolled}</td>
                  <td className={`${TD} text-right [font-variant-numeric:tabular-nums]`}>{path.certificatesValid}</td>
                </tr>
              ))}
            </Table>
          )}
        </Section>

        <ManagementSection management={evidence.management} timezone={tz} />
      </div>
    </>
  );
}

const LINK = `rounded font-semibold text-accent-ink hover:underline ${FOCUS_RING}`;

/**
 * Ścieżka NIS2 dla zarządu (D-241): każda osoba z kierownictwa (aktywne konta) z numerem ważnego certyfikatu i datą ukończenia albo „brak
 * ukończenia” - te same dane, które administrator widzi przy ścieżce („Osoby i certyfikaty”). Stan na dziś, niezależnie od okresu.
 */
function ManagementSection({ management, timezone }: { management: DashboardEvidence['management']; timezone: string }) {
  const { boardPath, rows } = management;
  const done = rows.filter((row) => row.completedAt !== null).length;
  return (
    <Section
      id="evidence-management"
      title="Ścieżka NIS2 dla zarządu"
      description={
        boardPath
          ? `Stan na dziś: osoby oznaczone jako kierownictwo i ukończenie ścieżki „${boardPath.name}” · ukończyło ${done} z ${rows.length}`
          : 'Szkolenie kierownictwa (art. 20 ust. 2 dyrektywy NIS2) - stan na dziś'
      }
    >
      {boardPath === null ? (
        <Empty>
          Nie wskazano ścieżki NIS2 dla zarządu.{' '}
          <Link href="/dashboard/assignments" className={LINK}>
            Wskaż ją w Szkoleniach
          </Link>
          , a osoby z kierownictwa oznacz w zakładce{' '}
          <Link href="/dashboard/users" className={LINK}>
            Zespół
          </Link>
          .
        </Empty>
      ) : rows.length === 0 ? (
        <Empty>
          Nikt nie jest oznaczony jako kierownictwo.{' '}
          <Link href="/dashboard/users" className={LINK}>
            Oznacz kierownictwo w zakładce Zespół
          </Link>
          .
        </Empty>
      ) : (
        <Table label="Ścieżka NIS2 dla zarządu" head={['Osoba', 'Dział', 'Numer certyfikatu', 'Data ukończenia']}>
          {rows.map((row, index) => (
            <tr key={`${row.name}-${index}`}>
              <td className={`${TD} font-semibold`}>{row.name}</td>
              <td className={`${TD} text-ink-2`}>{row.departmentName ?? 'Bez działu'}</td>
              <td className={`${TD} whitespace-nowrap [font-variant-numeric:tabular-nums]`}>
                {row.certificateNumber ?? <span className="text-muted">{row.completedAt ? 'certyfikat jeszcze niepobrany' : '-'}</span>}
              </td>
              <td className={`${TD} whitespace-nowrap [font-variant-numeric:tabular-nums]`}>
                {row.completedAt ? formatDateShort(row.completedAt, timezone) : <span className="font-semibold text-warning-ink">brak ukończenia</span>}
              </td>
            </tr>
          ))}
        </Table>
      )}
      <p className="text-xs text-muted" data-management-note>
        {MANAGEMENT_EVIDENCE_NOTE}
      </p>
    </Section>
  );
}
