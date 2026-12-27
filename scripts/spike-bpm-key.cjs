/* eslint-disable @typescript-eslint/no-require-imports */
/* SPIKE descartável: BPM + tom (Camelot) via essentia.js. Uso: node scripts/spike-bpm-key.cjs <arquivo|pasta>... */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { Essentia, EssentiaWASM } = require('essentia.js');

const SAMPLE_RATE = 44100;
const PITCH = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
// Índice = pitch class; valor = número Camelot.
const CAMELOT_MAJOR = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1];
const CAMELOT_MINOR = [5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10];

function toCamelot(key, scale) {
  const pc = PITCH[key];
  if (pc === undefined) return '?';
  return scale === 'minor' ? `${CAMELOT_MINOR[pc]}A` : `${CAMELOT_MAJOR[pc]}B`;
}

function decode(file) {
  const result = spawnSync(
    'ffmpeg',
    ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 'f32le', '-'],
    { maxBuffer: 1024 * 1024 * 1024, windowsHide: true },
  );
  if (result.status !== 0) throw new Error(`ffmpeg: ${String(result.stderr).slice(-200)}`);
  const buf = result.stdout;
  return new Float32Array(buf.buffer, buf.byteOffset, Math.floor(buf.byteLength / 4));
}

function listAudio(target) {
  if (fs.statSync(target).isDirectory()) {
    return fs
      .readdirSync(target)
      .filter((name) => /\.(mp3|flac|m4a|wav|aiff?)$/i.test(name))
      .map((name) => path.join(target, name));
  }
  return [target];
}

const essentia = new Essentia(EssentiaWASM);
const files = process.argv.slice(2).flatMap(listAudio);

for (const file of files) {
  const started = Date.now();
  const samples = decode(file);
  const decodedAt = Date.now();
  const vector = essentia.arrayToVector(samples);

  const key = essentia.KeyExtractor(vector, true, 4096, 4096, 12, 3500, 60, 25, 0.2, 'edma', SAMPLE_RATE);
  const keyAt = Date.now();
  const percival = essentia.PercivalBpmEstimator(vector, 1024, 2048, 128, 128, 210, 50, SAMPLE_RATE);
  const percivalAt = Date.now();
  const rhythm = essentia.RhythmExtractor2013(vector, 208, 'multifeature', 40);
  const rhythmAt = Date.now();
  vector.delete();

  console.log(
    JSON.stringify({
      file: path.basename(file),
      seconds: Math.round(samples.length / SAMPLE_RATE),
      camelot: toCamelot(key.key, key.scale),
      key: `${key.key} ${key.scale}`,
      keyStrength: Number(key.strength.toFixed(2)),
      bpmPercival: Number(percival.bpm.toFixed(2)),
      bpmRhythm2013: Number(rhythm.bpm.toFixed(2)),
      rhythmConfidence: Number(rhythm.confidence.toFixed(2)),
      ms: {
        decode: decodedAt - started,
        key: keyAt - decodedAt,
        percival: percivalAt - keyAt,
        rhythm2013: rhythmAt - percivalAt,
      },
    }),
  );
}
