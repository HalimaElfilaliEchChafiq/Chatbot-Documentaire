import { execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..', '..', '..');

const backupScript = path.resolve(__dirname, 'backup-local-db.mjs');
const restoreScript = path.resolve(__dirname, 'restore-local-db.mjs');

console.log('📦 Backup avant reset...');
execSync(`node "${backupScript}"`, { cwd: repoRoot, stdio: 'inherit', shell: true });

console.log('🧹 Reset Supabase...');
execSync('pnpm --filter web supabase db reset', { cwd: repoRoot, stdio: 'inherit', shell: true });

console.log('♻️  Restauration après reset...');
execSync(`node "${restoreScript}"`, { cwd: repoRoot, stdio: 'inherit', shell: true });

console.log('✅ Safe reset terminé.');
