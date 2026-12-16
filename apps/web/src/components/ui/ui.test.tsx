import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { Inbox } from '@/components/icons';
import Button, { ButtonLink } from './Button';
import Pill from './Pill';
import ProgressBar from './ProgressBar';
import EmptyState from './EmptyState';
import InitialsAvatar, { initialsFrom } from './InitialsAvatar';
import Card, { CardHeader } from './Card';
import PageContainer from './PageContainer';
import PageHeader from './PageHeader';
import StatCard, { StatGrid, StatGridSkeleton } from './StatCard';

describe('Button', () => {
  it('primary domyślnie, type=button i reaguje na klik', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Zapisz</Button>);
    const button = screen.getByRole('button', { name: 'Zapisz' });
    expect(button).toHaveAttribute('type', 'button');
    // h-btn = 40 px w jasnym motywie, pigułka 44 px w ciemnym panelu (D-257); poświata tylko w ciemnym panelu (shadow-glow).
    expect(button).toHaveClass('bg-accent-solid', 'h-btn', 'shadow-glow');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalled();
  });

  it('wariant secondary i rozmiar sm (32 px z myszą, 44 px na ekranie dotykowym - przegląd UI 2026-11-29)', () => {
    render(
      <Button variant="secondary" size="sm">
        Anuluj
      </Button>,
    );
    expect(screen.getByRole('button', { name: 'Anuluj' })).toHaveClass('bg-surface', 'h-8', '[@media(pointer:coarse)]:h-11');
  });

  it('rozmiary lg (48 px) i xl (56 px) bez h-btn/text-sm - bez tailwind-merge klasa z className nie nadpisze rozmiaru (D-260)', () => {
    const { rerender } = render(<Button size="lg">Kontynuuj</Button>);
    expect(screen.getByRole('button', { name: 'Kontynuuj' })).toHaveClass('h-12', 'text-base');
    expect(screen.getByRole('button', { name: 'Kontynuuj' })).not.toHaveClass('h-btn', 'text-sm');
    rerender(<Button size="xl">Kontynuuj</Button>);
    expect(screen.getByRole('button', { name: 'Kontynuuj' })).toHaveClass('h-14', 'px-8');
    expect(screen.getByRole('button', { name: 'Kontynuuj' })).not.toHaveClass('h-btn');
  });

  it('każdy wariant ma widoczny fokus z klawiatury; danger to ciemna czerwień z białym tekstem', () => {
    render(<Button variant="danger">Anuluj kampanię</Button>);
    const button = screen.getByRole('button', { name: 'Anuluj kampanię' });
    expect(button).toHaveClass('focus-visible:outline-2', 'focus-visible:outline-accent', 'bg-danger-fill', 'text-white');
  });

  it('disabled blokuje klik', () => {
    const onClick = vi.fn();
    render(
      <Button disabled onClick={onClick}>
        X
      </Button>,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('ButtonLink do /api/ to zwykły <a> z atrybutem download', () => {
    render(
      <ButtonLink href="/api/dashboard/export" variant="secondary" download>
        Eksportuj
      </ButtonLink>,
    );
    expect(screen.getByRole('link', { name: 'Eksportuj' })).toHaveAttribute('download');
  });
});

describe('Pill', () => {
  it('renderuje tekst i kropkę tylko na życzenie', () => {
    const { container, rerender } = render(<Pill tone="ok">Aktywny</Pill>);
    expect(screen.getByText('Aktywny')).toHaveClass('bg-success-soft');
    expect(container.querySelector('[data-pill-dot]')).toBeNull();
    rerender(
      <Pill tone="warn" dot>
        Zaproszony
      </Pill>,
    );
    expect(container.querySelector('[data-pill-dot]')).not.toBeNull();
  });

  it('tekst pigułek ok/warn/danger w tokenach *-ink (kontrast >= 4.5:1 w obu motywach - theme-contrast.test.ts)', () => {
    const { rerender } = render(<Pill tone="ok">Ukończony</Pill>);
    expect(screen.getByText('Ukończony')).toHaveClass('text-success-ink');
    rerender(<Pill tone="warn">Zaległy</Pill>);
    expect(screen.getByText('Zaległy')).toHaveClass('text-warning-ink');
    rerender(<Pill tone="danger">Nieudane</Pill>);
    expect(screen.getByText('Nieudane')).toHaveClass('bg-danger-soft', 'text-danger-ink');
  });
});

describe('ProgressBar', () => {
  it('ustawia aria-valuenow i ogranicza wartość do 0-100', () => {
    const { rerender } = render(<ProgressBar value={78} label="Ukończenie" />);
    expect(screen.getByRole('progressbar', { name: 'Ukończenie' })).toHaveAttribute('aria-valuenow', '78');
    rerender(<ProgressBar value={140} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    rerender(<ProgressBar value={-5} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });

  it('domyślnie 6 px, `thick` 8 px (D-260)', () => {
    const { rerender } = render(<ProgressBar value={50} />);
    expect(screen.getByRole('progressbar')).toHaveClass('h-1.5');
    rerender(<ProgressBar value={50} thick />);
    expect(screen.getByRole('progressbar')).toHaveClass('h-2');
    expect(screen.getByRole('progressbar')).not.toHaveClass('h-1.5');
  });
});

describe('EmptyState', () => {
  it('pokazuje nagłówek, zdanie i akcję', () => {
    render(
      <EmptyState
        icon={Inbox}
        title="Brak zespołu"
        description="Zaproś pierwszą osobę."
        action={<Button>Zaproś</Button>}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Brak zespołu' })).toBeInTheDocument();
    expect(screen.getByText('Zaproś pierwszą osobę.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Zaproś' })).toBeInTheDocument();
  });
});

describe('InitialsAvatar', () => {
  it('inicjały z imienia i nazwiska, a bez nich z e-maila', () => {
    expect(initialsFrom('Anna', 'Kowalska', 'x@y.pl')).toBe('AK');
    expect(initialsFrom(null, null, 'adrian.pozniak@firma.pl')).toBe('AP');
    expect(initialsFrom(null, null, 'jan@firma.pl')).toBe('J');
  });

  it('renderuje inicjały', () => {
    render(<InitialsAvatar initials="AK" />);
    expect(screen.getByText('AK')).toBeInTheDocument();
  });
});

describe('Card', () => {
  it('CardHeader pokazuje tytuł i akcję', () => {
    render(
      <Card>
        <CardHeader title="Działy" action={<a href="#a">Zobacz</a>} />
      </Card>,
    );
    expect(screen.getByRole('heading', { name: 'Działy' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Zobacz' })).toBeInTheDocument();
  });

  it('karta wyróżniona (D-257): obrys liliowy 35% i poświata; zwykła - linia i bez poświaty', () => {
    render(
      <>
        <Card highlight>wyróżniona</Card>
        <Card>zwykła</Card>
      </>,
    );
    expect(screen.getByText('wyróżniona')).toHaveClass('card-surface', 'border-lilac/35', 'shadow-glow-card');
    expect(screen.getByText('wyróżniona')).not.toHaveClass('border-border');
    expect(screen.getByText('zwykła')).toHaveClass('border-border', 'shadow-card');
    expect(screen.getByText('zwykła')).not.toHaveClass('shadow-glow-card');
  });

  it('promień tylko z tokenu karty (D-343: jeden promień kart w panelu)', () => {
    render(<Card>domyślna</Card>);
    expect(screen.getByText('domyślna')).toHaveClass('rounded-card');
    expect(screen.getByText('domyślna').className).not.toMatch(/rounded-(xl|2xl|3xl)/);
  });
});

describe('StatGrid / StatCard (D-351)', () => {
  it('osobne karty z ramką i promieniem z tokenu, bez cienia; akcja w rogu karty', () => {
    render(
      <StatGrid label="Podsumowanie">
        <StatCard label="Kampanie" icon={Inbox} value={7} detail="1 trwająca" action={<a href="/x">Zarządzaj</a>} />
        <StatCard label="Zgłoszenia" icon={Inbox} value={null} />
      </StatGrid>,
    );
    const grid = screen.getByRole('region', { name: 'Podsumowanie' });
    expect(grid.className).not.toMatch(/border|bg-/);
    const cell = screen.getByRole('group', { name: 'Kampanie' });
    expect(cell).toHaveClass('bg-surface', 'rounded-card', 'border');
    expect(cell.className).not.toMatch(/shadow-/);
    expect(cell).toHaveTextContent('7');
    expect(within(cell).getByRole('link', { name: 'Zarządzaj' })).toBeInTheDocument();
    expect(cell.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    // Brak danych: kreska dla oka, „brak danych” dla czytnika.
    expect(screen.getByRole('group', { name: 'Zgłoszenia' })).toHaveTextContent('brak danych');
  });

  it('szkielet ładowania: ten sam układ co karty, tyle kart ile kolumn, ukryty przed czytnikiem', () => {
    const { container } = render(<StatGridSkeleton columns={3} />);
    const skeleton = container.querySelector('[data-stat-skeleton]')!;
    expect(skeleton).toHaveAttribute('aria-hidden', 'true');
    expect(skeleton).toHaveClass('gap-3', 'sm:gap-5', 'sm:grid-cols-3');
    expect(skeleton.children).toHaveLength(3);
    // Wysokość karty z liczbą i opisem - niższy szkielet oznacza przeskok listy po wczytaniu.
    expect(skeleton.children[0]).toHaveClass('rounded-card', 'border', 'bg-surface', 'h-[120px]', 'sm:h-[128px]');
  });
});

describe('PageHeader', () => {
  it('tytuł 25 px pogrubiony na każdej szerokości, bez zdania pod tytułem (D-298, makiety dashboard-saas)', () => {
    const { container } = render(<PageHeader title="Kampanie" />);
    const heading = screen.getByRole('heading', { level: 1, name: 'Kampanie' });
    expect(heading).toHaveClass('text-[25px]', 'font-bold');
    expect(heading.className).not.toMatch(/(sm|lg):text-/);
    expect(container.querySelector('p')).toBeNull();
  });

  it('`large` (D-342): tytuł text-3xl zamiast 25 px', () => {
    render(<PageHeader title="Dashboard" large />);
    const heading = screen.getByRole('heading', { level: 1, name: 'Dashboard' });
    expect(heading).toHaveClass('text-3xl', 'font-bold');
    expect(heading).not.toHaveClass('text-[25px]');
  });

  it('objaśnienie w dymku „i”: ukryte, pokazuje się po fokusie i kliknięciu, Escape zamyka', () => {
    render(<PageHeader title="Zgłoszenia" info="Zgłoszenia symulacji nie trafiają do tej listy." />);
    expect(screen.queryByText('Zgłoszenia symulacji nie trafiają do tej listy.')).not.toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'O tej stronie' });
    // D-343: znak „i” neutralny - kółko z wyraźną ramką, bez fioletowego tła.
    const dot = button.querySelector('span[aria-hidden="true"]');
    expect(dot).toHaveClass('border-border-strong', 'text-muted');
    expect(dot?.className).not.toMatch(/accent/);
    fireEvent.click(button);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Zgłoszenia symulacji nie trafiają do tej listy.');
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    fireEvent.focus(button);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id);
  });

  it('dymek „i”: Tab otwiera, Enter przypina (zostaje), drugie Enter zamyka; utrata fokusu i klik poza zamykają', () => {
    render(
      <>
        <PageHeader title="Zgłoszenia" info="Objaśnienie" />
        <button type="button">dalej</button>
      </>,
    );
    const button = screen.getByRole('button', { name: 'O tej stronie' });
    fireEvent.focus(button);
    fireEvent.click(button); // Enter/Spacja na przycisku = click
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.click(button);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    fireEvent.focus(button);
    fireEvent.blur(button, { relatedTarget: screen.getByRole('button', { name: 'dalej' }) });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
  });

  it('dymek „i”: najechanie otwiera, zjechanie zamyka; po przypięciu zostaje po zjechaniu; Escape nie wychodzi poza dymek', () => {
    const outer = vi.fn();
    render(
      <div onKeyDown={outer}>
        <PageHeader title="Zgłoszenia" info="Objaśnienie" />
      </div>,
    );
    const button = screen.getByRole('button', { name: 'O tej stronie' });
    const root = button.parentElement!;
    fireEvent.mouseEnter(root);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.mouseLeave(root);
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    fireEvent.mouseEnter(root);
    fireEvent.click(button);
    fireEvent.mouseLeave(root);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    expect(outer).not.toHaveBeenCalled();
  });

  it('blok akcji ma flex-wrap i jest pełnej szerokości poniżej sm (przyciski flex-1), od sm wraca do naturalnej szerokości', () => {
    render(<PageHeader title="Kampanie" actions={<button type="button">Nowa</button>} />);
    const actionsBlock = screen.getByRole('button', { name: 'Nowa' }).parentElement!;
    expect(actionsBlock).toHaveClass('flex-wrap', 'w-full', 'sm:w-auto', '[&>*]:flex-1', 'sm:[&>*]:flex-none');
  });
});

describe('pola ustawień (D-318)', () => {
  it('pole edytowalne: lżejsza ramka, fokus = ramka akcentu i poświata; pole readonly ma ramkę akcentu przy fokusie w globals.css', async () => {
    const { FIELD_CLASS } = await import('@/app/dashboard/settings/settings-ui');
    expect(FIELD_CLASS).toContain('border-ink/20');
    expect(FIELD_CLASS).toContain('focus:border-accent');
    expect(FIELD_CLASS).toContain('focus:ring-2');
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');
    // Ścieżka od pliku testu (nie od cwd) - działa niezależnie od katalogu, z którego uruchomiono Vitest.
    const css = readFileSync(resolve(__dirname, '../../app/globals.css'), 'utf8');
    expect(css).toMatch(/\[readonly\]:focus\s*\{\s*border-color:\s*rgb\(var\(--c-accent\)\);/);
  });
});

describe('PageContainer', () => {
  it.each([
    [760, 'max-w-[760px]'],
    [900, 'max-w-[900px]'],
    [1080, 'max-w-[1080px]'],
    ['wide', 'max-w-[1440px]'],
    ['full', 'max-w-none'],
  ] as const)('size=%s ustawia %s, gutter 16 px na telefonie, 32 px od lg, górny odstęp 24 px; treść do lewej, bez mx-auto (D-314, D-316, D-321, D-326)', (size, maxW) => {
    render(<PageContainer size={size}>x</PageContainer>);
    const main = screen.getByText('x');
    expect(main.tagName).toBe('MAIN');
    expect(main).toHaveClass(maxW, 'w-full', 'px-4', 'pb-12', 'pt-6', 'sm:px-6', 'lg:px-8');
    // Osobno: `not.toHaveClass(a, b)` przechodzi, gdy brakuje choć jednej z klas.
    for (const cls of ['mx-auto', 'sm:pt-9', 'lg:px-10']) expect(main).not.toHaveClass(cls);
  });
});

describe('PageHeader - breadcrumb i podtytuł (D-314)', () => {
  it('breadcrumb nad tytułem: linki do poziomów wyżej, ostatni element bez linku z aria-current; podtytuł pod H1', () => {
    render(
      <PageHeader
        title="Przypisania"
        breadcrumbs={[{ label: 'Szkolenia', href: '/dashboard/courses' }, { label: 'Przypisania' }]}
        subtitle="Kursy i ścieżki"
      />,
    );
    const nav = screen.getByRole('navigation', { name: 'Ścieżka nawigacji' });
    expect(screen.getByRole('link', { name: 'Szkolenia' })).toHaveAttribute('href', '/dashboard/courses');
    expect(nav.querySelector('[aria-current="page"]')).toHaveTextContent('Przypisania');
    expect(screen.getByRole('heading', { level: 1, name: 'Przypisania' })).toBeInTheDocument();
    expect(screen.getByText('Kursy i ścieżki')).toHaveClass('text-sm', 'text-muted');
  });

  it('bez breadcrumbs i subtitle - sam tytuł (strony nieprzebudowane wyglądają jak dotąd)', () => {
    render(<PageHeader title="Kampanie" />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 }).parentElement!.nextElementSibling).toBeNull();
  });
});
