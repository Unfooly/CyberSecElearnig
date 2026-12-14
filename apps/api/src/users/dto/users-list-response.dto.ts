import { UserResponseDto } from './user-response.dto';

/** Liczby całej organizacji do kart nad listą Zespół (D-329) - niezależne od wyszukiwania, filtrów i strony. */
export class UsersSummaryDto {
  total!: number;
  active!: number;
  invited!: number;
}

export class UsersListResponseDto {
  items!: UserResponseDto[];
  /** Liczba osób pasujących do wyszukiwania i filtrów (stronicowanie). */
  total!: number;
  page!: number;
  pageSize!: number;
  summary!: UsersSummaryDto;
}
