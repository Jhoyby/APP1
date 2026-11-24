import { CanActivate, ExecutionContext, Global, Injectable, Module, NotFoundException } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DatabaseModule } from '../database/database.module';
import { SettingsService } from './settings.service';

/**
 * Bloque toutes les routes API lorsque le mode 404 est activé, sauf :
 * - /api/public/settings et /api/health (toujours accessibles)
 * - OPTIONS (CORS)
 * - PATCH /api/admin/settings (pour pouvoir désactiver le mode 404)
 */
@Injectable()
export class MaintenanceGuard implements CanActivate {
  constructor(private readonly settings: SettingsService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<{ path: string; method: string }>();
    const exempt =
      request.path === '/api/health' ||
      request.path === '/api/public/settings' ||
      request.method === 'OPTIONS' ||
      (request.method === 'PATCH' && request.path === '/api/admin/settings');
    if (exempt) return true;
    if (!this.settings.isMaintenance404()) return true;
    throw new NotFoundException('Non trouvé');
  }
}

@Global()
@Module({
  imports: [DatabaseModule],
  providers: [
    SettingsService,
    MaintenanceGuard,
    { provide: APP_GUARD, useClass: MaintenanceGuard },
  ],
  exports: [SettingsService],
})
export class SettingsModule {}
