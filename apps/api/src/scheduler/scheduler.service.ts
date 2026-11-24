import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as cron from 'node-cron';
import { FinanceService } from '../finance/finance.service';
import { SeedService } from '../seed/seed.service';

@Injectable()
export class SchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private task?: cron.ScheduledTask;

  constructor(private readonly finance: FinanceService, private readonly seed: SeedService) {}

  onModuleInit(): void {
    this.seed.seedIfEmpty();
    this.task = cron.schedule('59 23 * * *', () => this.dailyTasks(), { timezone: 'UTC' });
    this.logger.log('Planificateur actif : intérêts le dernier jour du mois, rappels J-5, clôture automatique.');
  }

  onModuleDestroy(): void {
    this.task?.stop();
  }

  dailyTasks(now = new Date()): { interest: unknown; reminders: number; closed: boolean } {
    const interest = this.finance.generateReminders(now);
    void interest;
    const isLastDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate() === now.getUTCDate();
    const period = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    let interestResult: unknown = null;
    if (isLastDay) {
      interestResult = this.finance.applyMonthlyInterest(undefined, period);
      this.logger.log(`Intérêts appliqués pour ${period}.`);
    }
    let closed = false;
    const cycles = this.finance.cycles();
    for (const cycle of cycles) {
      if (cycle.status === 'ACTIVE' && Date.parse(cycle.end_date) <= now.getTime()) {
        this.finance.closeCycle(cycle.id);
        closed = true;
        this.logger.log(`Exercice ${cycle.name} clôturé automatiquement.`);
      }
    }
    return { interest: interestResult, reminders: interest as number, closed };
  }
}
