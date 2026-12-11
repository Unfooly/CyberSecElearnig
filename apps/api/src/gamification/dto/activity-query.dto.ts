import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ActivityQueryDto {
  // Kursor następnej strony z poprzedniej odpowiedzi (`nextCursor`); format sprawdza parseActivityCursor (400 przy błędnym).
  // Kogo dotyczy oś - wyłącznie z JWT; dodatkowe pola odrzuca ValidationPipe (forbidNonWhitelisted).
  @IsOptional()
  @IsString()
  @MaxLength(120)
  before?: string;
}
