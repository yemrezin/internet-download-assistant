import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const safariResourcesDir = path.resolve(projectRoot, 'safari', 'Shared (Extension)', 'Resources');

console.log('🔄 Syncing web extension files to Safari Xcode Extension bundle...');

const copyDirs = [
  'background',
  'content',
  'hls-downloader',
  'icons',
  'options',
  'popup'
];

const copyFiles = [
  'manifest.json'
];

// Ensure target dir exists
fs.mkdirSync(safariResourcesDir, { recursive: true });

function copyRecursiveSync(src, dest) {
  const exists = fs.existsSync(src);
  const stats = exists && fs.statSync(src);
  const isDirectory = exists && stats.isDirectory();

  if (isDirectory) {
    if (!fs.existsSync(dest)) {
      fs.mkdirSync(dest, { recursive: true });
    }
    fs.readdirSync(src).forEach((childItemName) => {
      copyRecursiveSync(path.join(src, childItemName), path.join(dest, childItemName));
    });
  } else {
    fs.copyFileSync(src, dest);
  }
}

for (const dir of copyDirs) {
  const src = path.join(projectRoot, dir);
  const dest = path.join(safariResourcesDir, dir);
  if (fs.existsSync(src)) {
    copyRecursiveSync(src, dest);
    console.log(`  ✓ Synced directory: ${dir}`);
  }
}

for (const file of copyFiles) {
  const src = path.join(projectRoot, file);
  const dest = path.join(safariResourcesDir, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dest);
    console.log(`  ✓ Synced file: ${file}`);
  }
}

console.log('✅ Safari resources synced successfully to:', safariResourcesDir);
