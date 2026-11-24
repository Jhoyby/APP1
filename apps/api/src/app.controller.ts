import { Controller, Get } from '@nestjs/common';
import { SettingsService } from './settings/settings.service';

@Controller('api')
export class AppController {
  constructor(private readonly settings: SettingsService) {}

  @Get('health')
  health() {
    return { status: 'ok', service: 'ecoforce-api', version: '1.0.0', time: new Date().toISOString() };
  }

  /** Endpoint public : détermine si l'application est en mode 404 (maintenance). */
  @Get('public/settings')
  publicSettings() {
    return { maintenance: this.settings.isMaintenance404() };
  }
}
