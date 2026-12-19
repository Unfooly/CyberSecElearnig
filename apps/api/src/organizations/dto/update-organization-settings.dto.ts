import { IsBoolean, IsOptional, IsString, Matches, MaxLength, MinLength, ValidateIf } from 'class-validator';
import { Trim } from '../../common/transforms/trim';
import { IsIanaTimeZone } from '../../common/validators/iana-time-zone.validator';

// Bez znaków sterujących/formatujących (nazwa trafia do maili) - jak w RegisterDto.
const NO_CONTROL_CHARS = /^[^\p{Cc}\p{Cf}\p{Zl}\p{Zp}]*$/u;

export class UpdateOrganizationSettingsDto {
  // Nazwa wyświetlana organizacji (dane do faktury zmienia się osobno). Pomijana tylko, gdy pola nie ma: `@IsOptional()` przepuściłby
  // null bez walidacji, a kolumna jest NOT NULL (błąd 500 zamiast 400).
  @ValidateIf((_, value) => value !== undefined)
  @Trim()
  @IsString()
  @MinLength(2)
  @MaxLength(255)
  @Matches(NO_CONTROL_CHARS, { message: 'Pole zawiera niedozwolone znaki.' })
  name?: string;

  // "Pracownicy z adresem @domena mogą sami dołączyć" - włączenie wymaga
  // zweryfikowanej domeny (sprawdza serwis). Tu tylko przełącznik; sam przepływ
  // samodzielnego dołączania to osobne zadanie.
  @IsOptional()
  @IsBoolean()
  selfJoinEnabled?: boolean;

  // Ranking pracowników organizacji (XP, przypięte osiągnięcia; D-112) - domyślnie włączony.
  @IsOptional()
  @IsBoolean()
  leaderboardEnabled?: boolean;

  // Ocena maila przez AI w dodatku Outlooka (D-288) - treść maila trafia do dostawcy AI; domyślnie wyłączona.
  @IsOptional()
  @IsBoolean()
  mailAnalysisAiEnabled?: boolean;

  // Strefa czasowa organizacji (IANA); serwis zapisuje nazwę kanoniczną.
  @IsOptional()
  @IsIanaTimeZone()
  timezone?: string;
}
