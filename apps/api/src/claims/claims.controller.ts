import { Body, Controller, Get, Param, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { ClaimsService } from './claims.service';
import { ResolveClaimDto } from './dto';
import { AdminGuard, AuthenticatedRequest } from '../auth/guards';

@Controller('api/admin/claims')
@UseGuards(AdminGuard)
export class ClaimsAdminController {
  constructor(private readonly claims: ClaimsService) {}

  @Get()
  all(@Query('status') status?: string) {
    return this.claims.all(status);
  }

  @Patch(':id')
  resolve(@Param('id') id: string, @Body() dto: ResolveClaimDto, @Req() request: AuthenticatedRequest) {
    return this.claims.resolve({
      claimId: id,
      adminId: request.adminId!,
      status: dto.status as any,
      adminResponse: dto.adminResponse,
      regularization: dto.regularization,
    });
  }
}
