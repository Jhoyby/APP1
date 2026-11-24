import { Body, Controller, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { FinanceService } from './finance.service';
import { AuthenticatedRequest, MemberGuard } from '../auth/guards';
import { ClaimsService } from '../claims/claims.service';
import { SubmitClaimDto } from '../claims/dto';
import { DatabaseService } from '../database/database.service';

@Controller('api/member')
@UseGuards(MemberGuard)
export class MemberController {
  constructor(
    private readonly finance: FinanceService,
    private readonly claims: ClaimsService,
    private readonly db: DatabaseService,
  ) {}

  @Get('dashboard')
  dashboard(@Req() request: AuthenticatedRequest) {
    return this.finance.memberDashboard(request.userId!);
  }

  @Get('pending-contributions')
  pendingContributions(@Req() request: AuthenticatedRequest) {
    return this.finance.pendingContributions(request.userId!);
  }

  @Post('contributions/:id/accept')
  acceptContribution(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.finance.acceptContribution(request.userId!, id);
  }

  @Post('contributions/:id/refuse')
  refuseContribution(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    return this.finance.refuseContribution(request.userId!, id);
  }

  @Get('claims')
  myClaims(@Req() request: AuthenticatedRequest) {
    return this.claims.forMember(request.userId!);
  }

  @Post('claims')
  submitClaim(@Req() request: AuthenticatedRequest, @Body() dto: SubmitClaimDto) {
    return this.claims.submit({ userId: request.userId!, category: dto.category, description: dto.description, proofImage: dto.proofImage });
  }

  @Patch('notifications/:id/read')
  readNotification(@Param('id') id: string, @Req() request: AuthenticatedRequest) {
    const result = this.db.run('UPDATE Notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [id, request.userId!]);
    return { updated: result.changes > 0 };
  }

  @Get('history')
  history(@Req() request: AuthenticatedRequest) {
    return this.db
      .all(
        `SELECT p.*, c.name AS cycle_name FROM Payouts p JOIN FiscalCycles c ON c.id = p.cycle_id
         WHERE p.user_id = ? ORDER BY c.end_date DESC`,
        request.userId!,
      )
      .map((row: any) => ({
        cycleName: row.cycle_name,
        capital: row.capital_cents / 100,
        dividend: row.dividend_cents / 100,
        debtDeducted: row.debt_deducted_cents / 100,
        net: row.net_cents / 100,
      }));
  }
}
