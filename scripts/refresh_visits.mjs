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
const {tableDataKey, hydrateWorkflow} = await from('project.js');
const {syncProjectManifest} = await from('project-manifest.js');
const {executeWorkflow, validateWorkflow} = await from('core.js');

const root = join(dirname(new URL(import.meta.url).pathname), '..');
const bundlePath = join(root, 'fieldwork-project.json.gz');
const bundle = JSON.parse(gunzipSync(readFileSync(bundlePath)));
const bytes = readFileSync(join(root, 'data', 'visits.csv'));
const csv = parseCSV(bytes.toString('utf8'), 250_000, 40_000_000);
const source = {filename: 'visits.csv', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), rows: csv.rows.length};

// THE VISITS ONLY, by the file they were read from, each table input read again with its own key columns and value
// column, as it was configured: the register and any other table are left as they are. Where the bundle keeps its
// tables apart, under payloads by dataRef, as Fieldwork exports them now, the visits go there.
const tables = new Map();
for (const w of bundle.workflows)
  for (const node of w.document.nodes)
    if (node.type === 'table_input' && node.params.source?.filename === 'visits.csv') {
      const {keys, valueField} = node.params, at = JSON.stringify([keys, valueField]);
      if (!tables.has(at)) {
        const data = {...dataTable(csv, {keys, valueField}), source};
        tables.set(at, {data, ref: tableDataKey(data)});
      }
      const {data, ref} = tables.get(at), {data: _held, ...rest} = node.params;
      node.params = bundle.payloads ? {...rest, source, dataRef: ref} : {...rest, source, dataRef: ref, data};
    }
if (bundle.payloads) {
  for (const {data, ref} of tables.values()) bundle.payloads[ref] = data;
  const used = new Set(bundle.workflows.flatMap(w => w.document.nodes.map(n => n.params?.dataRef).filter(Boolean)));
  for (const key of Object.keys(bundle.payloads)) if (!used.has(key)) delete bundle.payloads[key];
}
bundle.project.changedAt = bundle.exportedAt = new Date().toISOString();

const reasoner = {reason: async () => ({conclusions: []})};
for (const w of bundle.workflows) {
  syncProjectManifest(w.document, true);
  const document = hydrateWorkflow(structuredClone(w.document), bundle.payloads ?? {}, true);
  validateWorkflow(document);
  const run = await executeWorkflow(document, reasoner);
  const failed = run.unfinished?.length ? run.unfinished.map(u => `${u.nodeId}: ${u.message}`).join('; ') : '';
  if (failed) throw new Error(`${w.document.name}: ${failed}`);
  console.log(`ran: ${w.document.name}`);
}
writeFileSync(bundlePath, gzipSync(JSON.stringify(bundle)));
console.log(`wrote ${bundlePath}: ${bundle.workflows.length} workflows, ${source.rows} visits, ${tables.size} readings of them`);
