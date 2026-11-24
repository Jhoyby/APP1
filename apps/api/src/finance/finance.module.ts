import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { FinanceService } from './finance.service';
import { MailModule } from '../mail/mail.module';

@Module({ imports: [DatabaseModule, MailModule], providers: [FinanceService], exports: [FinanceService] })
export class FinanceModule {}
