import { IsBoolean, IsDateString, IsIn, IsNotEmpty, IsNumber, IsOptional, IsPositive, IsString, Max, Min } from 'class-validator';import { Type } from 'class-transformer';

export class CreateMemberDto {
  @IsString() @IsNotEmpty() fullName!: string;
  @IsString() @IsNotEmpty() phone!: string;
  @Type(() => Number) @IsNumber() @IsPositive() monthlyCommitment!: number;
  @Type(() => Number) @IsNumber() @Min(0) @IsOptional() socialFund?: number;
  @IsOptional() @IsString() initialPin?: string;
}

export class UpdateMemberDto {
  @IsOptional() @IsString() fullName?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @Type(() => Number) @IsNumber() @IsPositive() monthlyCommitment?: number;
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) socialFund?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @IsBoolean() resetPin?: boolean;
}

export class UpdateSettingsDto {
  /** Taux d'intérêt mensuel en % (0-50). */
  @IsOptional() @Type(() => Number) @IsNumber() @Min(0) @Max(50)
  interestRatePercent?: number;
  /** Active/désactive le mode 404 global. */
  @IsOptional() @IsBoolean()
  maintenance404?: boolean;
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

export class RepayDto {
  @Type(() => Number) @IsNumber() @IsPositive() amount!: number;
}
