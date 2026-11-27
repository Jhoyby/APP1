import { IsString, IsNotEmpty, IsOptional, MinLength } from 'class-validator';

export class MemberLoginDto {
  /** Téléphone ou nom du membre. */
  @IsOptional() @IsString() @IsNotEmpty() identifier?: string;
  /** Alias accepté pour `identifier` (nom). */
  @IsOptional() @IsString() @IsNotEmpty() name?: string;
  /** Alias accepté pour `identifier` (nom complet). */
  @IsOptional() @IsString() @IsNotEmpty() fullName?: string;
  /** Alias accepté pour `identifier` (téléphone). */
  @IsOptional() @IsString() @IsNotEmpty() phone?: string;
  @IsString() @IsNotEmpty() password!: string;
  @IsOptional() @IsString() deviceKey?: string;
}

export class AdminLoginDto {
  @IsString() @IsNotEmpty() username!: string;
  @IsString() @IsNotEmpty() password!: string;
}

export class ChangePasswordDto {
  @IsString() @IsNotEmpty() currentPassword!: string;
  @IsString() @MinLength(10) newPassword!: string;
}
