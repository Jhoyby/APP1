import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { FinanceModule } from '../finance/finance.module';
import { ClaimsService } from './claims.service';
import { ClaimsAdminController } from './claims.controller';

@Module({ imports: [DatabaseModule, AuthModule, FinanceModule], providers: [ClaimsService], controllers: [ClaimsAdminController], exports: [ClaimsService] })
export class ClaimsModule {}
