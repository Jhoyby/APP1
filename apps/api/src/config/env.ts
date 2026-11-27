import { config } from 'dotenv';
import * as path from 'node:path';

// Charge .env depuis le dossier courant puis depuis la racine du monorepo.
config({ path: path.resolve(process.cwd(), '.env') });
config({ path: path.resolve(__dirname, '../../../../.env') });
