import { readFileSync } from 'node:fs';
import { parseReports } from './parse.js';
import { summarize } from './summarize.js';

const file = process.argv[2];
const text = file ? readFileSync(file, 'utf8') : readFileSync(0, 'utf8');
const summary = summarize(parseReports(text));
process.stdout.write(summary + (summary.endsWith('\n') ? '' : '\n'));
