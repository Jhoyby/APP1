import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { AdminGuard, AuthenticatedRequest, MemberGuard } from '../auth/guards';
import { AiService } from './ai.service';
import { AskAiDto } from './dto';

@Controller('api/admin/ai')
@UseGuards(AdminGuard)
export class AdminAiController {
  constructor(private readonly ai: AiService) {}

  @Get('insights')
  insights(@Query('refresh') refresh?: string) {
    return this.ai.insights(refresh === '1' || refresh === 'true');
  }

  @Get('risk-scores')
  async riskScores() {
    const data = await this.ai.insights();
    return {
      generatedAt: data.generatedAt,
      provider: data.provider,
      cycle: data.cycle,
      riskScores: data.riskScores,
    };
  }

  @Get('forecast')
  async forecast() {
    const data = await this.ai.insights();
    return {
      generatedAt: data.generatedAt,
      provider: data.provider,
      cycle: data.cycle,
      forecast: data.forecast,
    };
  }

  @Post('ask')
  ask(@Body() dto: AskAiDto) {
    return this.ai.ask(dto.question.trim());
  }
}

@Controller('api/member/ai')
@UseGuards(MemberGuard)
export class MemberAiController {
  constructor(private readonly ai: AiService) {}

  @Get('advice')
  advice(@Req() request: AuthenticatedRequest) {
    return this.ai.memberAdvice(request.userId!);
  }
}
