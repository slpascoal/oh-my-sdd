import { existsSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const entry = 'ui/.output/public/index.html';
const sources = ['ui/app', 'ui/nuxt.config.ts', 'ui/package.json', 'ui/package-lock.json'];

function newestMtime(path) {
  if (!existsSync(path)) return 0;
  const stat = statSync(path);
  if (!stat.isDirectory()) return stat.mtimeMs;
  let newest = stat.mtimeMs;
  for (const name of readdirSync(path)) {
    newest = Math.max(newest, newestMtime(join(path, name)));
  }
  return newest;
}

const built = existsSync(entry) ? statSync(entry).mtimeMs : 0;
const newestSource = Math.max(...sources.map(newestMtime));

if (built && built >= newestSource) {
  process.exit(0);
}

const major = Number(process.versions.node.split('.')[0]);
if (major < 22) {
  console.error(`prepack: build da UI está desatualizado e nuxt generate exige Node 22.22+ (atual: ${process.versions.node}). Rode "npm run build:ui" com Node 22+.`);
  process.exit(1);
}

const result = spawnSync('npm', ['--prefix', 'ui', 'run', 'generate'], { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(result.status ?? 1);
