import './config/env';
import { DatabaseService } from './database/database.service';
import { FinanceService } from './finance/finance.service';
import { MailService } from './mail/mail.service';
import { SeedService } from './seed/seed.service';

const db = new DatabaseService();
const finance = new FinanceService(db, new MailService(db));
const seed = new SeedService(db, finance);
seed.seed();
console.log('Jeu de démonstration ECOFORCE généré avec succès.');
db.onModuleDestroy();
