import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const template = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
const knowledge = fs.readFileSync(path.join(root, 'src/knowledge.js'), 'utf8')
  .replaceAll('export const ', 'const ');
const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8')
  .replace("import {processes,frequencyFactors,demoState} from './knowledge.js';\n\n", '');

const standalone = template
  .replace('<link rel="stylesheet" href="./styles.css" />', `<style>${css}</style>`)
  .replace('<script type="module" src="./src/app.js"></script>', `<script>${knowledge}\n${app}</script>`);

fs.mkdirSync(path.join(root, 'outputs'), {recursive: true});
fs.writeFileSync(path.join(root, 'outputs/auditor-standalone.html'), standalone);
fs.writeFileSync(path.join(root, 'outputs/index.html'), standalone);
console.log(`Standalone built: ${Buffer.byteLength(standalone)} bytes`);
