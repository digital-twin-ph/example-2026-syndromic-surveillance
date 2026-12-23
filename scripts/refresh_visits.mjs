// The visits, read again into every workflow (2026-12-23), after scripts/silence.py left out a week of East Urgent Care.
//
// Every table input gets the visits as Tabular data reads data/visits.csv, as build_project.mjs made them; nothing else
// in any workflow changes. Each workflow is then validated and run headless before the file is written. Unlike
// build_project.mjs, which added workflows 4 and 5 to the project of 2026-11-21, this can be run again.
//
// node scripts/refresh_visits.mjs <a Fieldwork checkout, built>
import {readFileSync, writeFileSync} from 'node:fs';
import {gunzipSync, gzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {join, dirname} from 'node:path';

const fieldwork = process.argv[2];
if (!fieldwork) throw new Error('Give the path of a built Fieldwork checkout.');
const from = path => import(pathToFileURL(join(fieldwork, 'build', path)).href);
const {parseCSV} = await from('input-data.js');
const {dataTable} = await from('data-table.js');
const {tableDataKey} = await from('project.js');
const {syncProjectManifest} = await from('project-manifest.js');
const {executeWorkflow, validateWorkflow} = await from('core.js');

const root = join(dirname(new URL(import.meta.url).pathname), '..');
const bundlePath = join(root, 'fieldwork-project.json.gz');
const bundle = JSON.parse(gunzipSync(readFileSync(bundlePath)));
const bytes = readFileSync(join(root, 'data', 'visits.csv'));
const csv = parseCSV(bytes.toString('utf8'), 250_000, 40_000_000), valueField = 'age_years';
const keys = csv.headers.filter(h => h !== valueField);
const source = {filename: 'visits.csv', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), rows: csv.rows.length};
const data = {...dataTable(csv, {keys, valueField}), source};

for (const w of bundle.workflows)
  for (const node of w.document.nodes)
    if (node.type === 'table_input') node.params = {...node.params, keys, valueField, source, dataRef: tableDataKey(data), data};
bundle.project.changedAt = bundle.exportedAt = new Date().toISOString();

const reasoner = {reason: async () => ({conclusions: []})};
for (const w of bundle.workflows) {
  syncProjectManifest(w.document, true);
  validateWorkflow(w.document);
  const run = await executeWorkflow(structuredClone(w.document), reasoner);
  const failed = run.unfinished?.length ? run.unfinished.map(u => `${u.nodeId}: ${u.message}`).join('; ') : '';
  if (failed) throw new Error(`${w.document.name}: ${failed}`);
  console.log(`ran: ${w.document.name}`);
}
writeFileSync(bundlePath, gzipSync(JSON.stringify(bundle)));
console.log(`wrote ${bundlePath}: ${bundle.workflows.length} workflows, ${source.rows} visits`);
