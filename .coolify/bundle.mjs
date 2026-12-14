import { createHash } from 'node:crypto';
import { isUtf8 } from 'node:buffer';
import { readFile, readdir } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';

const app = new URL('../', import.meta.url);
const origin = new URL(process.argv[2]);
if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/') {
  throw new Error('Pass the staging HTTPS origin without a path.');
}

async function collect(directory) {
  const entries = await readdir(new URL(directory + '/', app), { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const path = directory + '/' + entry.name;
    if (path === 'public/assets') continue;
    if (entry.isDirectory()) files.push(...await collect(path));
    else if (entry.isFile()) files.push(path);
    else throw new Error('Unexpected file type: ' + path);
  }
  return files;
}

const files = ['package.json', 'package-lock.json', 'server.mjs', ...await collect('src'), ...await collect('public')];
const archive = {};
for (const file of files) {
  const bytes = await readFile(new URL(file, app));
  const encoding = isUtf8(bytes) ? 'utf8' : 'base64';
  archive[file] = [bytes.toString(encoding), encoding];
}
const encoded = gzipSync(JSON.stringify(archive)).toString('base64');
const unpack = [
  'const fs = require("node:fs");',
  'const path = require("node:path");',
  'const zlib = require("node:zlib");',
  'const archive = "/tmp/mockup-maps-source";',
  'const files = JSON.parse(zlib.gunzipSync(Buffer.from(fs.readFileSync(archive, "utf8"), "base64")));',
  'for (const [file, [content, encoding]] of Object.entries(files)) {',
  'fs.mkdirSync(path.dirname(file), { recursive: true });',
  'fs.writeFileSync(file, content, encoding);',
  '}',
  'fs.unlinkSync(archive);',
].join(' ');

const template = await readFile(new URL('Dockerfile', app), 'utf8');
const chunks = encoded.match(/.{1,24000}/g);
const unpackSteps = chunks.map(chunk => 'RUN echo ' + chunk + ' >> /tmp/mockup-maps-source');
unpackSteps.push('RUN ' + JSON.stringify(['node', '-e', unpack]));
unpackSteps.push('RUN npm ci --no-audit --no-fund');
const sourceInstructions = 'COPY package.json package-lock.json ./\nRUN npm ci --no-audit --no-fund\n'
  + 'COPY src ./src\nCOPY server.mjs ./\nCOPY public ./public';
if (!template.includes(sourceInstructions)) throw new Error('Dockerfile is missing the source copy instructions.');
const dockerfile = template.replace(sourceInstructions, unpackSteps.join('\n'))
  .replace('COPY --from=build /app/server.mjs ./', 'ENV MOCKUP_MAPS_ORIGIN=' + origin.origin
    + '\nCOPY --from=build /app/server.mjs ./');
const release = createHash('sha256').update(dockerfile).digest('hex');
process.stdout.write('# Mock-up Maps staging bundle SHA-256: ' + release + '\n' + dockerfile);
