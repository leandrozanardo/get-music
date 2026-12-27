import fs from 'node:fs';

const panel = fs.readFileSync('components/download-panel.tsx', 'utf8');
const sourcePanel = fs.readFileSync('components/source-panel.tsx', 'utf8');
const metadataPanel = fs.readFileSync('components/metadata-panel.tsx', 'utf8');

function fail(code, message) {
  console.error(message);
  process.exit(code);
}

for (const label of ['YouTube', 'Spotify', 'Tracks', 'Metadados']) {
  if (!panel.includes(label)) fail(1, `missing category ${label}`);
}
for (const label of ['Faixa', 'Playlist']) {
  if (!sourcePanel.includes(`label: "${label}"`)) fail(2, `missing sub tab ${label}`);
}
if (!/showDirectoryPicker/i.test(metadataPanel)) fail(3, 'metadata panel missing picker branch');
if (!/rootDir|Preencher metadados/i.test(metadataPanel)) fail(4, 'metadata panel missing path mode');

console.log('ui-tabs-ok');
