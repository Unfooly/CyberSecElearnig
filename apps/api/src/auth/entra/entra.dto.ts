import { IsBoolean, IsString, Length, Matches, MaxLength } from 'class-validator';

/** Powrót od Microsoftu (panel przekazuje `code` i `state` z adresu oraz bilet z ciasteczka httpOnly). */
export class EntraCallbackDto {
  @IsString()
  @Length(1, 8192)
  code!: string;

  // 32 bajty w base64url (entra-flow.ts).
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  state!: string;

  @IsString()
  @Matches(/^[A-Za-z0-9_-]+$/)
  @MaxLength(2048)
  ticket!: string;
}

export class UpdateSsoSettingsDto {
  @IsBoolean()
  requireSso!: boolean;
}
