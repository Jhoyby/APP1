import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AdminGuard, MemberGuard } from './guards';

@Module({
  imports: [DatabaseModule],
  controllers: [AuthController],
  providers: [AuthService, MemberGuard, AdminGuard],
  exports: [AuthService, MemberGuard, AdminGuard],
})
export class AuthModule {}
