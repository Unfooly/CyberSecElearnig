import { notFound } from 'next/navigation';
import { Inbox } from '@/components/icons';
import { Role } from '@cyberszkolo/shared';
import AppShell from '@/components/shell/AppShell';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import EmptyState from '@/components/ui/EmptyState';
import PageContainer from '@/components/ui/PageContainer';
import PageHeader from '@/components/ui/PageHeader';
import Pill from '@/components/ui/Pill';
import ProgressBar from '@/components/ui/ProgressBar';
import { SearchInput, SelectField } from '@/components/ui/Fields';
import { Table, Td, Th, Tr } from '@/components/ui/Table';
import HarnessModal from './HarnessModal';
import { HARNESS_ADMIN, HARNESS_EMPLOYEE } from '../harness-org';

// Podgląd ciemnego motywu panelu administratora (D-237) bez backendu i logowania - WYŁĄCZNIE do zrzutów i ręcznego przeglądu (plik `.dev.tsx`
// istnieje tylko z NEXT_PUBLIC_DEV_HARNESS=1, notFound() to druga linia obrony). Wspólne elementy panelu (formularze, przyciski, tabela,
// pusty stan, okno) w szkielecie panelu (AppShell, D-257); sam dashboard - /dev/dashboard-harness. `?modal=1` - otwarte okno;
// `?shell=employee` - szkielet panelu pracownika (poziomy pasek zamiast paska bocznego).
export default function AdminThemeHarnessPage({ searchParams = {} }: { searchParams?: { modal?: string; shell?: string } }) {
  if (process.env.NEXT_PUBLIC_DEV_HARNESS !== '1') notFound();
  return (
    <AppShell
      {...(searchParams.shell === 'employee'
        ? { userEmail: HARNESS_EMPLOYEE.email, role: Role.EMPLOYEE, navPreview: HARNESS_EMPLOYEE.nav, currentPath: '/courses' }
        : { userEmail: HARNESS_ADMIN.email, navPreview: HARNESS_ADMIN.nav, currentPath: '/dashboard' })}
    >
      <PageContainer size="wide">
        <PageHeader title="Elementy panelu" info="Podgląd motywu" />

        <Card className="mb-6 p-5">
          <h2 className="mb-3 text-lg font-bold">Formularze, przyciski i stany</h2>
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            <SearchInput placeholder="Szukaj osoby" aria-label="Szukaj osoby" />
            <SelectField aria-label="Dział" defaultValue="all">
              <option value="all">Wszystkie działy</option>
              <option value="f">Finanse</option>
            </SelectField>
            <input type="date" aria-label="Termin" className="h-10 rounded-btn border border-border-strong bg-surface px-3 text-ink" defaultValue="2026-12-15" />
          </div>
          <div className="mb-4 flex flex-wrap gap-2">
            <Button>Przypisz kurs</Button>
            <Button variant="secondary">Anuluj</Button>
            <Button variant="ghost">Szczegóły</Button>
            <Button variant="danger">Anuluj kampanię</Button>
            <Button disabled>Wyłączony</Button>
          </div>
          <div className="mb-4 flex flex-wrap gap-2">
            <Pill tone="ok" dot>
              Ukończony
            </Pill>
            <Pill tone="warn" dot>
              Po terminie
            </Pill>
            <Pill tone="danger">Nieudane</Pill>
            <Pill tone="acc">W toku</Pill>
            <Pill tone="off">Wyłączone</Pill>
          </div>
          <div className="mb-4 max-w-sm space-y-2">
            <ProgressBar value={92} tone="success" label="Ukończenie IT" />
            <ProgressBar value={64} tone="accent" label="Ukończenie Sprzedaż" />
            <ProgressBar value={31} tone="warning" label="Ukończenie Finanse" />
          </div>
          <p role="status" className="mb-2 rounded-btn bg-success-soft px-3 py-2 text-sm text-success-ink">
            Zapisano ustawienia.
          </p>
          <p role="alert" className="rounded-btn bg-danger-soft px-3 py-2 text-sm text-danger-ink">
            Nie udało się zapisać - spróbuj ponownie.
          </p>
        </Card>

        <Card id="status" className="mb-6">
          <Table>
            <thead>
              <tr>
                <Th>Osoba</Th>
                <Th>Dział</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Anna Nowak', 'Finanse', <Pill key="a" tone="ok">Ukończone</Pill>],
                ['Jan Kowalski', 'Sprzedaż', <Pill key="b" tone="warn">Po terminie</Pill>],
                ['Ewa Wiśniewska', 'IT', <Pill key="c" tone="acc">W toku</Pill>],
              ].map(([name, department, status]) => (
                <Tr key={String(name)}>
                  <Td className="font-semibold">{name}</Td>
                  <Td className="text-muted">{department}</Td>
                  <Td>{status}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        </Card>

        <Card className="mb-6">
          <EmptyState icon={Inbox} title="Brak zgłoszeń w tym okresie" description="Gdy pracownicy zgłoszą podejrzaną wiadomość, zobaczysz ją tutaj." />
        </Card>
      </PageContainer>
      {searchParams.modal === '1' && <HarnessModal />}
    </AppShell>
  );
}
