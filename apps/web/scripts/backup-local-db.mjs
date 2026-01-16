import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const backupsDir = path.resolve(__dirname, '..', 'supabase', 'backups');

fs.mkdirSync(backupsDir, { recursive: true });

const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupPath = path.join(backupsDir, `local-db-${timestamp}.sql`);

const dumpCommand = `pnpm --filter web supabase db dump --local --data-only --schema public --schema storage > "${backupPath}"`;

console.log(`📦 Backup en cours: ${backupPath}`);
execSync(dumpCommand, { cwd: repoRoot, stdio: 'inherit', shell: true });
console.log(`✅ Backup terminé: ${backupPath}`);
