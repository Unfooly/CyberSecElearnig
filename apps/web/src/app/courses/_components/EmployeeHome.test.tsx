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

describe('EmployeeHome - układ D-339 (makieta „new desig” Moduły)', () => {
  it('powitanie, podtytuł „X z Y modułów ukończonych · N XP do Poziomu L”, pigułka z łącznym XP; karta „Aktywna misja” bez opisu (katalog pomija przypisane)', () => {
    render(
      <EmployeeHome
        courses={[course('1', 'COMPLETED'), course('2', 'IN_PROGRESS'), course('3', 'NOT_STARTED')]}
        catalog={[catalogItem('k1', 'Odbierz podejrzany telefon.')]}
        gamification={gamification}
        firstName="Jakub"
        contentBase="/content"
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Cześć, Jakub' })).toBeInTheDocument();
    expect(screen.getByText(/^Ukończone moduły: 1 z 3 · 1\s?150 XP do Poziomu 14$/)).toBeInTheDocument();
    expect(screen.getByText(/^15\s850 XP$/)).toBeInTheDocument();
    // Podtytuł nieprzypisanego modułu jest tylko w sekcji „Katalog”, nigdy na karcie „Aktywna misja”.
    const hero = screen.getByRole('heading', { level: 2, name: 'Moduł 2' }).closest('section');
    expect(hero).not.toBeNull();
    expect(within(hero as HTMLElement).queryByText('Odbierz podejrzany telefon.')).not.toBeInTheDocument();

    // Jedyny pełny fioletowy przycisk to „Kontynuuj moduł” na karcie aktywnego modułu.
    const cta = screen.getByRole('link', { name: 'Kontynuuj moduł' });
    expect(cta).toHaveAttribute('href', '/courses/2');
    expect(document.querySelectorAll('.bg-accent-solid')).toHaveLength(1);

    // W siatce ten sam moduł wyróżniony obwódką; pozostałe bez.
    const grid = within(screen.getByRole('region', { name: 'Twoje moduły' }));
    const cards = grid.getAllByRole('link');
    expect(cards.filter((card) => card.getAttribute('data-active') === 'true').map((card) => card.getAttribute('href'))).toEqual(['/courses/2']);
  });

  it('bez grywalizacji: podtytuł tylko z modułami, bez pigułki XP; bez przypisań i grywalizacji - bez podtytułu', () => {
    const { unmount } = render(<EmployeeHome courses={[course('1', 'COMPLETED')]} catalog={null} gamification={null} firstName={null} contentBase="/content" />);
    expect(screen.getByText('Ukończone moduły: 1 z 1')).toBeInTheDocument();
    expect(screen.queryByText(/XP/)).not.toBeInTheDocument();
    unmount();

    const { container } = render(<EmployeeHome courses={[]} catalog={null} gamification={null} firstName={null} contentBase="/content" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Twoje szkolenia' })).toBeInTheDocument();
    expect(container.querySelector('h1 + p')).toBeNull();
  });
});
