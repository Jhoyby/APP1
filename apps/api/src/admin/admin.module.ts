import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { FinanceModule } from '../finance/finance.module';
import { MailModule } from '../mail/mail.module';
import { SettingsModule } from '../settings/settings.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
import { SeedService } from '../seed/seed.service';

@Module({ imports: [DatabaseModule, AuthModule, FinanceModule, MailModule, SettingsModule], providers: [AdminService, SeedService], controllers: [AdminController], exports: [AdminService] })
export class AdminModule {}
