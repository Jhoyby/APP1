import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthModule } from '../auth/auth.module';
import { ClaimsModule } from '../claims/claims.module';
import { FinanceModule } from './finance.module';
import { MemberController } from './member.controller';

@Module({ imports: [DatabaseModule, AuthModule, ClaimsModule, FinanceModule], controllers: [MemberController] })
export class MemberModule {}
