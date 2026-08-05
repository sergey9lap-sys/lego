import sharp from 'sharp';

const input = process.argv[2];
const output = process.argv[3];

if (!input || !output) {
  throw new Error('Usage: node scripts/remove-green.mjs <input> <output>');
}

const { data, info } = await sharp(input)
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });

for (let index = 0; index < data.length; index += 4) {
  const red = data[index];
  const green = data[index + 1];
  const blue = data[index + 2];
  const dominance = green - Math.max(red, blue);
  const alpha = Math.round(255 * (1 - Math.max(0, Math.min(1, (dominance - 18) / 105))));

  data[index + 1] = Math.min(green, Math.round(Math.max(red, blue) * 1.08));
  data[index + 3] = Math.min(data[index + 3], alpha);
}

await sharp(data, { raw: info })
  .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .webp({ quality: 88, alphaQuality: 95, smartSubsample: true })
  .toFile(output);
