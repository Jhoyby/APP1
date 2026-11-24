import { IsString, IsNotEmpty, IsOptional, MinLength } from 'class-validator';

export class MemberLoginDto {
  @IsString() @IsNotEmpty() phone!: string;
  @IsString() @IsNotEmpty() password!: string;
  @IsOptional() @IsString() deviceKey?: string;
}

export class AdminLoginDto {
  @IsString() @IsNotEmpty() secret!: string;
  @IsString() @IsNotEmpty() password!: string;
  @IsOptional() @IsString() deviceKey?: string;
}

export class ChangePasswordDto {
  @IsString() @IsNotEmpty() currentPassword!: string;
  @IsString() @MinLength(10) newPassword!: string;
}
