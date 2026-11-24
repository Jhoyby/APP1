import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AuthModule } from './auth/auth.module';
import { DatabaseModule } from './database/database.module';
import { FinanceModule } from './finance/finance.module';
import { MemberModule } from './finance/member.module';
import { ClaimsModule } from './claims/claims.module';
import { AdminModule } from './admin/admin.module';
import { AiModule } from './ai/ai.module';
import { MailModule } from './mail/mail.module';
import { SettingsModule } from './settings/settings.module';
import { SeedService } from './seed/seed.service';
import { SchedulerService } from './scheduler/scheduler.service';

@Module({
  imports: [DatabaseModule, AuthModule, FinanceModule, ClaimsModule, MemberModule, AdminModule, AiModule, MailModule, SettingsModule],
  controllers: [AppController],
  providers: [SeedService, SchedulerService],
})
export class AppModule {}
