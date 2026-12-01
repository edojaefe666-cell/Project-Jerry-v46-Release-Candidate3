import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const IMPORT = "import { gscCompetitorRouter } from './src/routes/gscCompetitorsRuntime.ts';";
const APP_ANCHOR = 'const app = express();';
const JSON_ANCHOR = "app.use(express.json({ limit: '12mb' }));";
const MOUNT = "app.use('/api/gsc', gscCompetitorRouter);";

function count(source, value) {
  return source.split(value).length - 1;
}

/** Apply the GSC router integration only when the verified server anchors are unique. */
export function integrateGscCompetitorRouter(source) {
  if (typeof source !== 'string' || !source.trim()) {
    throw new Error('A non-empty Express server source is required.');
  }

  let normalizedSource = source;
  const journalAwaitAt = normalizedSource.indexOf('const journalBtcSatoshis = await ');
  if (journalAwaitAt >= 0) {
    const callbackStart = normalizedSource.lastIndexOf('runIdempotentWorkspaceCommand(', journalAwaitAt);
    const callbackArrow = normalizedSource.indexOf('(current) => {', callbackStart);
    if (callbackStart < 0 || callbackArrow < callbackStart || callbackArrow > journalAwaitAt) {
      throw new Error('Could not safely locate the legacy async workspace callback.');
    }
    const beforeArrow = normalizedSource.slice(callbackStart, callbackArrow);
    if (!/\basync\s*$/.test(beforeArrow)) {
      normalizedSource = normalizedSource.slice(0, callbackArrow) + 'async ' + normalizedSource.slice(callbackArrow);
    }
  }

  const hasImport = normalizedSource.includes(IMPORT);
  const hasMount = normalizedSource.includes(MOUNT);
  if (hasImport || hasMount) {
    if (hasImport && hasMount && count(normalizedSource, IMPORT) === 1 && count(normalizedSource, MOUNT) === 1) {
      return normalizedSource;
    }
    throw new Error('GSC router integration is partially present or duplicated; refusing an unsafe patch.');
  }

  if (count(normalizedSource, APP_ANCHOR) !== 1 || count(normalizedSource, JSON_ANCHOR) !== 1) {
    throw new Error('Expected exactly one Express app and JSON middleware anchor; server layout needs review.');
  }

  const withImport = `${IMPORT}\n${normalizedSource}`;
  return withImport.replace(JSON_ANCHOR, `${JSON_ANCHOR}\n${MOUNT}`);
}

async function main() {
  const serverPath = path.resolve(process.argv[2] ?? 'server.ts');
  const source = await fs.readFile(serverPath, 'utf8');
  const updated = integrateGscCompetitorRouter(source);
  if (updated !== source) await fs.writeFile(serverPath, updated, 'utf8');
  process.stdout.write('GSC competitor router mounted at /api/gsc.\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
}
