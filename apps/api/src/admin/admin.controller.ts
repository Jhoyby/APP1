import { BadRequestException, Body, Controller, Delete, Get, Header, NotFoundException, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AdminGuard, AuthenticatedRequest } from '../auth/guards';
import { AdminService } from './admin.service';
import {
  AssistanceDto,
  BroadcastMailDto,
  ContributionDto,
  CreateMemberDto,
  DebtDto,
  ImportMembersDto,
  RepayDto,
  ResetDatabaseDto,
  UpdateCyclePeriodDto,
  UpdateMemberDto,
  UpdateSettingsDto,
} from './dto';
import { FinanceService } from '../finance/finance.service';
import { MailService } from '../mail/mail.service';
import { toCents } from '../common/money';

@Controller('api/admin')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly finance: FinanceService,
    private readonly mail: MailService,
  ) {}

  @Get('overview')
  overview() {
    return this.finance.adminOverview();
  }

  @Get('settings')
  settings() {
    return this.admin.getSettings();
  }

  @Patch('settings')
  updateSettings(@Body() dto: UpdateSettingsDto) {
    return this.admin.updateSettings(dto);
  }

  @Get('mails')
  mails() {
    const mails = this.mail.list();
    return {
      total: mails.length,
      pending: this.mail.pendingCount(),
      sent: this.mail.count('SENT'),
      failed: this.mail.count('FAILED'),
      mails,
    };
  }

  @Get('mails/:id')
  mailDetail(@Param('id') id: string) {
    const mail = this.mail.list().find((row) => row.id === id);
    if (!mail) throw new NotFoundException('Mail introuvable.');
    return mail;
  }

  @Post('mails/broadcast')
  async broadcast(@Body() dto: BroadcastMailDto) {
    return { sent: await this.mail.broadcast(dto) };
  }

  @Post('mails/:id/send')
  async sendMail(@Param('id') id: string) {
    return this.mail.sendNow(id);
  }

  @Delete('members/:id')
  deleteMember(@Param('id') id: string) {
    return this.admin.deleteMember(id);
  }

  @Post('database/reset')
  resetDatabase(@Body() dto: ResetDatabaseDto) {
    return this.admin.resetDatabase({ reseedDemo: dto.reseedDemo });
  }

  @Post('cycle/period')
  setCyclePeriod(@Body() dto: UpdateCyclePeriodDto) {
    return this.admin.setCyclePeriod(dto);
  }

  @Get('members/csv')
  membersCsv() {
    return this.admin.membersCsv();
  }

  @Get('cycle/contributions/csv')
  cycleContributionsCsv() {
    return this.finance.contributionsCsv();
  }

  @Get('evolution')
  evolution() {
    return this.admin.evolution();
  }

  @Get('members')
  members() {
    return this.admin.listUsers();
  }

  @Get('members/details')
  memberDetails() {
    return this.finance.membersOverview();
  }

  @Post('members')
  createMember(@Body() dto: CreateMemberDto) {
    return this.admin.createMember(dto);
  }

  @Patch('members/:id')
  updateMember(@Param('id') id: string, @Body() dto: UpdateMemberDto, @Req() request: AuthenticatedRequest) {
    return this.admin.updateMember({ ...dto, memberId: id }, request.adminId!);
  }

  @Post('contributions')
  contribute(@Body() dto: ContributionDto, @Req() request: AuthenticatedRequest) {
    return this.finance.recordContribution({
      memberId: dto.memberId,
      monthNumber: dto.monthNumber,
      amount: toCents(dto.amount),
      fundType: dto.fundType,
      paymentDate: dto.paymentDate,
      adminId: request.adminId!,
      requireAcceptance: dto.requireAcceptance,
    });
  }

  @Post('debts')
  issueDebt(@Body() dto: DebtDto, @Req() request: AuthenticatedRequest) {
    return this.finance.issueDebt(dto.memberId, toCents(dto.principal), request.adminId!);
  }

  @Post('debts/:id/repay')
  repay(@Param('id') id: string, @Body() dto: RepayDto, @Req() request: AuthenticatedRequest) {
    return this.finance.repayDebt(id, toCents(dto.amount), request.adminId!);
  }

  @Get('debts')
  debts() {
    return this.admin.debts();
  }

  @Get('ledger')
  ledger(@Query('limit') limit?: string) {
    return this.admin.ledger(limit ? Number(limit) : 100);
  }

  @Get('audit')
  audit(@Query('limit') limit?: string) {
    return this.admin.audit(limit ? Number(limit) : 100);
  }

  @Get('cycle/close-preview')
  closePreview(@Query('cycleId') cycleId?: string) {
    return this.finance.closePreview(cycleId);
  }

  @Post('members/import')
  importMembers(@Body() dto: ImportMembersDto, @Req() request: AuthenticatedRequest) {
    return this.admin.importMembers(dto, request.adminId!);
  }

  @Post('cycle/reset-financials')
  resetFinancials(@Req() request: AuthenticatedRequest) {
    return this.admin.resetMemberFinancials(request.adminId!);
  }
  @Get('assistances')
  assistances() {
    return this.admin.listAssistances();
  }

  @Post('assistances')
  createAssistance(@Body() dto: AssistanceDto, @Req() request: AuthenticatedRequest) {
    return this.admin.createAssistance(dto, request.adminId!);
  }

  @Get('cycle/report')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  report(@Query('cycleId') cycleId?: string) {
    return this.admin.reportCsv(cycleId);
  }

  @Get('cycle/history')
  cycleHistory() {
    return this.finance.cycles();
  }

  @Post('cycle/close')
  close(@Body() body: { cycleId?: string }, @Req() request: AuthenticatedRequest) {
    return this.finance.closeCycle(body?.cycleId, request.adminId!);
  }

  @Post('cycle/apply-interest')
  applyInterest(@Body() body: { cycleId?: string; period?: string }) {
    return this.finance.applyMonthlyInterest(body?.cycleId, body?.period);
  }

  @Post('cycle/reminders')
  reminders() {
    return { created: this.finance.generateReminders() };
  }

  @Get('payouts')
  payouts(@Query('cycleId') cycleId?: string) {
    return this.admin.payouts(cycleId);
  }
}
