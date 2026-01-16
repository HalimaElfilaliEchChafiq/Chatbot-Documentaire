import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const repoRoot = path.resolve(__dirname, '..', '..', '..');
const backupsDir = path.resolve(__dirname, '..', 'supabase', 'backups');
const configPath = path.resolve(__dirname, '..', 'supabase', 'config.toml');

if (!fs.existsSync(backupsDir)) {
  console.error('❌ Dossier de backups introuvable.');
  process.exit(1);
}

const args = process.argv.slice(2);
let backupPath = args[0];

if (!backupPath) {
  const backups = fs
    .readdirSync(backupsDir)
    .filter((file) => file.endsWith('.sql'))
    .map((file) => ({
      file,
      fullPath: path.join(backupsDir, file),
      mtime: fs.statSync(path.join(backupsDir, file)).mtimeMs,
    }))
    .sort((a, b) => b.mtime - a.mtime);

  if (!backups.length) {
    console.error('❌ Aucun backup trouvé.');
    process.exit(1);
  }

  const latestBackup = backups.at(0);
  if (!latestBackup) {
    console.error('❌ Aucun backup trouvé.');
    process.exit(1);
  }

  backupPath = latestBackup.fullPath;
}

if (!fs.existsSync(backupPath)) {
  console.error(`❌ Backup introuvable: ${backupPath}`);
  process.exit(1);
}

if (!fs.existsSync(configPath)) {
  console.error('❌ config.toml introuvable.');
  process.exit(1);
}

const config = fs.readFileSync(configPath, 'utf-8');
const match = config.match(/project_id\s*=\s*"([^"]+)"/);
if (!match) {
  console.error('❌ project_id introuvable dans config.toml');
  process.exit(1);
}

const projectId = match[1];
const containerName = `supabase_db_${projectId}`;

const restoreCommand = `docker exec -i ${containerName} psql -U postgres -d postgres < "${backupPath}"`;

console.log(`♻️  Restauration depuis: ${backupPath}`);
execSync(restoreCommand, { cwd: repoRoot, stdio: 'inherit', shell: 'powershell.exe' });
console.log('✅ Restauration terminée.');
