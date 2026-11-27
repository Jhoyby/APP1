import { IsArray, IsBoolean, IsDateString, IsIn, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString, Max, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateMemberDto {
  @IsString() @IsNotEmpty() fullName!: string;
  @IsOptional() @IsIn(['M', 'F']) sex?: 'M' | 'F';
  @IsString() @IsNotEmpty() phone!: string;
  @Type(() => Number) @IsNumber() @IsPositive() monthlyCommitment!: number;
  @Type(() => Number) @IsNumber() @Min(0) @IsOptional() socialFund?: number;
  /** Mot de passe attribué au membre par l'administrateur. Si vide, un mot de passe fort est généré. */
  @IsOptional() @IsString() password?: string;
  /** Alias accepté pour `password`. */
  @IsOptional() @IsString() initialPassword?: string;
  /** @deprecated Alias historique pour `password`. */
  @IsOptional() @IsString() initialPin?: string;
  /** false = conserve le mot de passe initial (import en masse). */
  @IsOptional() @IsBoolean() requirePinChange?: boolean;
}

export class UpdateMemberDto {
  @IsOptional() @IsString() fullName?: string;
  @IsOptional() @IsIn(['M', 'F']) sex?: 'M' | 'F';
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive() monthlyCommitment?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) socialFund?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  /** Réattribuer un nouveau mot de passe (généré et affiché une fois) au membre. */
  @IsOptional() @IsBoolean() resetPassword?: boolean;
  /** Nouveau mot de passe attribué par l'administrateur. */
  @IsOptional() @IsString() newPassword?: string;
  /** @deprecated Alias historique pour `resetPassword`. */
  @IsOptional() @IsBoolean() resetPin?: boolean;
}

export class ImportMemberDto {
  @IsString() @IsNotEmpty() fullName!: string;
  @IsOptional() @IsIn(['M', 'F']) sex?: 'M' | 'F';
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() initialPin?: string;
}

export class ImportMembersDto {
  @IsArray() @ValidateNested({ each: true }) @Type(() => ImportMemberDto)
  members!: ImportMemberDto[];
}

export class UpdateSettingsDto {
  /** Taux d'intérêt mensuel en % (0-50). */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(50)
  interestRatePercent?: number;
  /** Active/désactive le mode 404 global. */
  @IsOptional() @IsBoolean()
  maintenance404?: boolean;
  /** Montant d'épargne mensuel standard (FC). */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  monthlySavings?: number;
  /** Montant du fonds social mensuel standard (FC). */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0)
  monthlySocial?: number;
  /** Applique ces montants à tous les membres. */
  @IsOptional() @IsBoolean()
  applyMonthlyToAllMembers?: boolean;
}

export class BroadcastMailDto {
  @IsOptional() @IsString() subject?: string;
  @IsOptional() @IsString() body?: string;
  @IsOptional() @IsBoolean() includeSuspended?: boolean;
}

export class ResetDatabaseDto {
  @IsOptional() @IsBoolean() reseedDemo?: boolean;
}

export class UpdateCyclePeriodDto {
  @IsString() @IsDateString() startDate!: string;
  @IsString() @IsDateString() endDate!: string;
}

export class ContributionDto {
  @IsString() @IsNotEmpty() memberId!: string;
  @Type(() => Number) @IsNumber() @Min(1) @Max(12) monthNumber!: number;
  @Type(() => Number) @IsNumber() @IsPositive() amount!: number;
  @IsOptional() @IsIn(['SAVINGS', 'SOCIAL']) fundType?: 'SAVINGS' | 'SOCIAL';
  @IsOptional() @IsString() paymentDate?: string;
  /** Si vrai : le membre doit valider la contribution avant qu'elle n'entre en épargne. */
  @IsOptional() @IsBoolean() requireAcceptance?: boolean;
}

export class DebtDto {
  @IsString() @IsNotEmpty() memberId!: string;
  @Type(() => Number) @IsNumber() @IsPositive() principal!: number;
}

export class AssistanceDto {
  @IsString() @IsNotEmpty() memberId!: string;
  @IsIn(['MARIAGE', 'MALADE', 'DECES']) type!: 'MARIAGE' | 'MALADE' | 'DECES';
  @Type(() => Number) @IsNumber() @IsPositive() amount!: number;
  @IsOptional() @IsString() note?: string;
}

export class RepayDto {
  @Type(() => Number) @IsNumber() @IsPositive() amount!: number;
}
