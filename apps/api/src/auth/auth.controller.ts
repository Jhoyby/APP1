import { BadRequestException, Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AdminLoginDto, ChangePasswordDto, MemberLoginDto } from './dto';
import { AdminGuard, AllowTemp, AuthenticatedRequest, MemberGuard } from './guards';

@Controller('api/auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('member/login')
  login(@Body() dto: MemberLoginDto, @Req() request: AuthenticatedRequest) {
    const identifier = (dto.identifier || dto.name || dto.fullName || dto.phone || '').trim();
    if (!identifier) throw new BadRequestException('Saisissez votre numéro de téléphone ou votre nom.');
    return this.auth.loginMember(identifier, dto.password, dto.deviceKey || request.ip);
  }

  @Post('admin/login')
  adminLogin(@Body() dto: AdminLoginDto) {
    return this.auth.adminLogin(dto.username, dto.password);
  }

  @Post('password/change')
  @UseGuards(MemberGuard)
  @AllowTemp()
  changePassword(@Req() request: AuthenticatedRequest, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(request.userId!, dto.currentPassword, dto.newPassword);
  }

  @Get('me')
  @UseGuards(MemberGuard)
  me(@Req() request: AuthenticatedRequest) {
    const user = this.auth.findUser(request.userId!);
    return {
      id: user.id,
      memberCode: user.member_code,
      fullName: user.full_name,
      phoneNumber: user.phone_number,
      monthlyCommitment: user.monthly_commitment_cents / 100,
      mustChangePassword: !!user.must_change_password,
    };
  }

  @Get('admin/me')
  @UseGuards(AdminGuard)
  adminMe(@Req() request: AuthenticatedRequest) {
    const admin = this.auth.findUser(request.adminId!);
    return { id: admin.id, fullName: admin.full_name, role: admin.role };
  }
}
