import { ASSIGNABLE_ROLES, Role, UserStatus } from '@cyberszkolo/shared';

// Ręcznie odwzorowane DTO z apps/api/src/users/dto/ - ten sam, udokumentowany
// dług techniczny co przy kursach/dashboardzie (patrz apps/web/src/lib/courses-types.ts).
// Role/UserStatus/ASSIGNABLE_ROLES same są już współdzielone przez
// @cyberszkolo/shared (patrz packages/shared) - nie duplikujemy ich tutaj.

export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number];
export { ASSIGNABLE_ROLES };
export type { UserStatus };

export const ROLE_LABELS: Record<AssignableRole, string> = {
  [Role.ORG_ADMIN]: 'Administrator organizacji',
  [Role.DEPARTMENT_MANAGER]: 'Kierownik działu',
  [Role.EMPLOYEE]: 'Pracownik',
};

export interface DepartmentOption {
  id: string;
  name: string;
}

/** Dział z listy GET /users/departments. */
export interface DepartmentListItem extends DepartmentOption {
  /** Liczba osób, także zaproszonych (D-351). Opcjonalne: starsze API go nie zwraca - wtedy kreska. */
  people?: number;
}

export interface UserListItem {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  role: AssignableRole;
  status: UserStatus;
  department: DepartmentOption | null;
  /** Kierownictwo / organ zarządzający - szkolenia NIS2 (D-241). */
  isManagement: boolean;
  createdAt: string;
}

export interface InviteUserResult extends UserListItem {
  inviteEmailSent: boolean;
}

/** Liczby całej organizacji do paska nad listą Zespół (D-329) - niezależne od wyszukiwania, filtrów i strony. */
export interface UsersSummary {
  total: number;
  active: number;
  invited: number;
}

export interface UsersListResponse {
  items: UserListItem[];
  /** Osoby pasujące do wyszukiwania i filtrów (stronicowanie). */
  total: number;
  page: number;
  pageSize: number;
  /** Opcjonalne: starsze API (w trakcie wdrożenia) go nie zwraca - karty pokazują wtedy kreskę. */
  summary?: UsersSummary;
}
