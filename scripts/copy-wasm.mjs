import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const src = path.join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const dest = path.join(root, 'public', 'wasm');

if (!fs.existsSync(src)) {
  console.log('[copy-wasm] @mediapipe/tasks-vision wasm folder not found, skipping.');
  process.exit(0);
}

fs.mkdirSync(dest, { recursive: true });
let count = 0;
for (const file of fs.readdirSync(src)) {
  fs.copyFileSync(path.join(src, file), path.join(dest, file));
  count++;
}
console.log(`[copy-wasm] Copied ${count} MediaPipe WASM runtime files to public/wasm/`);
