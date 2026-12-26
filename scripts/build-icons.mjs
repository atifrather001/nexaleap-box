import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'src', 'renderer', 'src', 'assets', 'logo.svg');
const buildDir = path.join(root, 'build');
const iconPng = path.join(buildDir, 'icon.png');
const iconIco = path.join(buildDir, 'icon.ico');
const sizes = [256, 128, 64, 48, 32, 16];

mkdirSync(buildDir, { recursive: true });
copyFileSync(source, path.join(buildDir, 'icon.svg'));

await sharp(source).resize(512, 512).png().toFile(iconPng);

const scratchDir = path.join(buildDir, '.icon-sources');
mkdirSync(scratchDir, { recursive: true });
const icoSources = [];
try {
  for (const size of sizes) {
    const output = path.join(scratchDir, `icon-${size}.png`);
    await sharp(source).resize(size, size).png().toFile(output);
    icoSources.push(output);
  }
  const icoBuffer = await pngToIco(icoSources);
  writeFileSync(iconIco, icoBuffer);
} finally {
  rmSync(scratchDir, { recursive: true, force: true });
}
console.log(`Generated ${iconPng} and ${iconIco} with sizes ${sizes.join(', ')}.`);
