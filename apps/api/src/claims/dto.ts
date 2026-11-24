import { IsIn, IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class SubmitClaimDto {
  @IsIn(['MISSING_CONTRIBUTION', 'DEBT_CALCULATION', 'OTHER']) category!: string;
  @IsString() @MinLength(5) @MaxLength(2000) description!: string;
  @IsOptional() @IsString() proofImage?: string;
}

export class ResolveClaimDto {
  @IsIn(['OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED']) status!: string;
  @IsOptional() @IsString() @MaxLength(2000) adminResponse?: string;
  @IsOptional() regularization?: { month: number; amount: number; fundType?: 'SAVINGS' | 'SOCIAL' };
}
