import fs from 'node:fs';

const panel = fs.readFileSync('components/download-panel.tsx', 'utf8');
const metadataPanel = fs.readFileSync('components/metadata-panel.tsx', 'utf8');

if (!/YouTube/.test(panel) || !/Spotify/.test(panel) || !/Playlist YouTube/.test(panel)) {
  console.error('missing tab labels');
  process.exit(1);
}

if (!/Metadados/.test(panel)) {
  console.error('missing Metadados tab');
  process.exit(1);
}

const tabLabels = [...panel.matchAll(/label:\s*"([^"]+)"/g)].map((m) => m[1]);
if (tabLabels.some((label) => /Baixar/i.test(label))) {
  console.error('tab labels must not include Baixar', tabLabels);
  process.exit(2);
}

if (!/showDirectoryPicker/i.test(metadataPanel)) {
  console.error('metadata panel missing picker branch');
  process.exit(3);
}

if (!/rootDir|Preencher metadados/i.test(metadataPanel)) {
  console.error('metadata panel missing path mode');
  process.exit(4);
}

console.log('ui-tabs-ok');
