import { describe, it, expect, vi } from 'vitest';

// CourseCatalog (sekcja „Katalog”) jest komponentem klienckim z routerem.
vi.mock('next/navigation', () => ({ usePathname: () => '/courses', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
import { render, screen, within } from '@testing-library/react';
import EmployeeHome from './EmployeeHome';
import type { CourseAssignmentSummary, CourseCatalogItem } from '@/lib/courses-types';
import type { GamificationOverview } from '@/lib/gamification-types';

const course = (id: string, status: CourseAssignmentSummary['status'], over: Partial<CourseAssignmentSummary> = {}): CourseAssignmentSummary => ({
  assignmentId: `a-${id}`,
  courseId: id,
  title: `Moduł ${id}`,
  category: 'GENERAL_AWARENESS',
  durationMinutes: 6,
  mandatory: true,
  status,
  score: null,
  dueDate: null,
  completedAt: null,
  currentBlockIndex: status === 'IN_PROGRESS' ? 1 : status === 'COMPLETED' ? 4 : 0,
  totalBlocks: 4,
  ...over,
});

const gamification: GamificationOverview = { avatarUrl: null, xp: 15850, level: 13, nextLevelXp: 17000, currentLevelProgressPercent: 40, badges: [] };
const catalogItem = (courseId: string, subtitle: string): CourseCatalogItem => ({
  courseId,
  title: `Moduł ${courseId}`,
  subtitle,
  level: null,
  objectives: [],
  category: 'GENERAL_AWARENESS',
  durationMinutes: 6,
  totalBlocks: 4,
});

describe('EmployeeHome - układ D-340 (druga makieta „Moduły”)', () => {
  it('powitanie „Cześć, Imię!”, podtytuł „Masz X modułów do ukończenia · Zostało N XP do Poziomu L”, pigułki (miejsce, XP), dwie kolumny', () => {
    render(
      <EmployeeHome
        courses={[course('1', 'COMPLETED'), course('2', 'IN_PROGRESS', { subtitle: 'Odbierz podejrzany telefon.' }), course('3', 'NOT_STARTED')]}
        catalog={[catalogItem('k1', 'Podtytuł z katalogu.')]}
        gamification={gamification}
        firstName="Jakub"
        lastInitial="P"
        rank={1}
        badges={{ unlocked: 3, total: 8 }}
        contentBase="/content"
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Cześć, Jakub!' })).toBeInTheDocument();
    expect(screen.getByText(/^Masz 2 moduły do ukończenia · Zostało 1\s?150 XP do Poziomu 14$/)).toBeInTheDocument();
    const pills = within(screen.getByRole('list', { name: 'Twoje statystyki' }));
    expect(pills.getByText('#1 w firmie')).toBeInTheDocument();
    expect(pills.getByText(/^15\s850 XP$/)).toBeInTheDocument();
    // Awatar w powitaniu ozdobny - czytnik słyszy jeden „Twój avatar” (w „Twoim profilu”); inicjały w obu jak w profilu („JP”).
    expect(screen.getAllByRole('img', { name: 'Twój avatar' })).toHaveLength(1);

    // Hero z opisem z API (D-340), karta profilu z imieniem i osiągnięciami, ciekawostki.
    const hero = screen.getByRole('heading', { level: 2, name: 'Moduł 2' }).closest('section') as HTMLElement;
    expect(within(hero).getByText('Odbierz podejrzany telefon.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Twój profil' })).toBeInTheDocument();
    expect(screen.getByText('Jakub P.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Osiągnięcia (3 z 8)' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Czy wiesz, że...?' })).toBeInTheDocument();
    // Bez misji tygodniowej z makiety (B-236).
    expect(screen.queryByText(/Misja tygodniowa/i)).not.toBeInTheDocument();

    // Jedyny pełny fioletowy przycisk to „Kontynuuj naukę” w hero (karty i katalog bez pełnego fioletu).
    expect(screen.getByRole('link', { name: 'Kontynuuj naukę' })).toHaveAttribute('href', '/courses/2');
    expect(document.querySelectorAll('.bg-accent-solid')).toHaveLength(1);

    // W siatce ten sam moduł wyróżniony ramką; pozostałe bez.
    const grid = within(screen.getByRole('region', { name: 'Twoje moduły' }));
    const active = grid.getAllByRole('link').filter((card) => card.getAttribute('data-active') === 'true');
    expect(active.map((card) => card.getAttribute('href'))).toEqual(['/courses/2']);
  });

  it('podtytuł: odmiana „1 moduł / 5 modułów”; wszystko ukończone - gratulacja tylko w hero (bez powtórzenia); bez rankingu - bez pigułki miejsca', () => {
    const { unmount } = render(<EmployeeHome courses={[course('1', 'NOT_STARTED')]} catalog={null} gamification={gamification} firstName={null} contentBase="/content" />);
    expect(screen.getByText(/^Masz 1 moduł do ukończenia ·/)).toBeInTheDocument();
    expect(screen.queryByText(/w firmie/)).not.toBeInTheDocument();
    unmount();

    const five = ['1', '2', '3', '4', '5'].map((id) => course(id, 'NOT_STARTED'));
    const { unmount: unmountFive } = render(<EmployeeHome courses={five} catalog={null} gamification={null} firstName={null} contentBase="/content" />);
    expect(screen.getByText('Masz 5 modułów do ukończenia')).toBeInTheDocument();
    unmountFive();

    const { container } = render(<EmployeeHome courses={[course('1', 'COMPLETED')]} catalog={null} gamification={null} firstName={null} contentBase="/content" />);
    expect(screen.getAllByText('Wszystkie moduły ukończone')).toHaveLength(1);
    expect(container.querySelector('h1 + p')).toBeNull();
  });

  it('bez grywalizacji: bez pigułek XP i karty profilu; bez przypisań i grywalizacji - bez podtytułu', () => {
    const { unmount } = render(<EmployeeHome courses={[course('1', 'COMPLETED')]} catalog={null} gamification={null} firstName={null} contentBase="/content" />);
    expect(screen.queryByRole('list', { name: 'Twoje statystyki' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Twój profil' })).not.toBeInTheDocument();
    unmount();

    const { container } = render(<EmployeeHome courses={[]} catalog={null} gamification={null} firstName={null} contentBase="/content" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Twoje szkolenia' })).toBeInTheDocument();
    expect(container.querySelector('h1 + p')).toBeNull();
  });
});
