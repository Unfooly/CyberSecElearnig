import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { BODY_MAX_LENGTH, HEADERS_MAX_LENGTH, SENDER_MAX_LENGTH, SUBJECT_MAX_LENGTH } from './create-threat-report.dto';

export const MAX_ANALYSIS_LINKS = 30;
/**
 * Limity tak, żeby całe żądanie (20k treści + 20k nagłówków + 30 linków) mieściło się w limicie ciała 100 kB (common/body-parsing);
 * okienko (PR 3) przycina przed wysłaniem. Tekst linku bywa długi (akapit w <a>) - przyjmujemy 500 znaków, do AI idzie 200.
 */
export const LINK_HREF_MAX_LENGTH = 1000;
export const LINK_TEXT_MAX_LENGTH = 500;
export const LINK_TEXT_SENT_LENGTH = 200;

export class AnalyzeMailLinkDto {
  @IsString()
  @MaxLength(LINK_HREF_MAX_LENGTH)
  href!: string;

  @IsString()
  @MaxLength(LINK_TEXT_MAX_LENGTH)
  text!: string;
}

/**
 * Wiadomość do oceny AI z okienka „Sprawdź maila” (D-288). Limity jak przy zgłoszeniu (okienko przycina przed wysłaniem). Nic z tego
 * nie jest zapisywane - serwis wybiera nagłówki istotne dla oceny nadawcy i przekazuje całość dostawcy AI.
 */
export class AnalyzeMailDto {
  @IsString()
  @MaxLength(SENDER_MAX_LENGTH)
  sender!: string;

  @IsString()
  @MaxLength(SUBJECT_MAX_LENGTH)
  subject!: string;

  @IsOptional()
  @IsString()
  @MaxLength(BODY_MAX_LENGTH)
  body?: string;

  @IsOptional()
  @IsString()
  @MaxLength(HEADERS_MAX_LENGTH)
  headers?: string;

  // Linki z treści HTML (adres docelowy i tekst) - w treści tekstowej adresów często nie widać.
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_ANALYSIS_LINKS)
  @ValidateNested({ each: true })
  @Type(() => AnalyzeMailLinkDto)
  links?: AnalyzeMailLinkDto[];
}
