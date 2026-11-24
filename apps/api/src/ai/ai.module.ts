import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { FinanceModule } from '../finance/finance.module';
import { AdminAiController, MemberAiController } from './ai.controller';
import { AiService } from './ai.service';
import { LlmProvider } from './llm.provider';

@Module({
  imports: [DatabaseModule, AuthModule, FinanceModule],
  controllers: [AdminAiController, MemberAiController],
  providers: [AiService, LlmProvider],
  exports: [AiService],
})
export class AiModule {}
