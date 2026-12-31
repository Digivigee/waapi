const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

async function createIco(sourcePath, sizes, outPaths) {
  const pngBuffers = [];
  for (const s of sizes) {
    const buf = await sharp(sourcePath)
      .resize(s, s, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toBuffer();
    pngBuffers.push({ size: s, data: buf });
  }

  const numImages = pngBuffers.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type 1 = icon
  header.writeUInt16LE(numImages, 4);

  let offset = 6 + numImages * 16;
  const entries = [];
  for (const item of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(item.size >= 256 ? 0 : item.size, 0); // width
    entry.writeUInt8(item.size >= 256 ? 0 : item.size, 1); // height
    entry.writeUInt8(0, 2); // color count
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(item.data.length, 8); // size
    entry.writeUInt32LE(offset, 12); // offset
    entries.push(entry);
    offset += item.data.length;
  }

  const finalBuf = Buffer.concat([header, ...entries, ...pngBuffers.map(p => p.data)]);
  for (const outPath of outPaths) {
    fs.writeFileSync(outPath, finalBuf);
    console.log('Saved ICO to', outPath, `(${finalBuf.length} bytes)`);
  }
}

async function generateAll() {
  const src = 'public/wamic-symbol.png';
  if (!fs.existsSync(src)) {
    throw new Error('Missing source: ' + src);
  }

  const pngConfigs = [
    { size: 16, outs: ['public/favicon-16x16.png'] },
    { size: 32, outs: ['public/favicon-32x32.png', 'src/app/icon.png'] },
    { size: 48, outs: ['public/favicon-48x48.png'] },
    { size: 64, outs: ['public/favicon-64x64.png'] },
    { size: 128, outs: ['public/favicon-128x128.png'] },
    { size: 180, outs: ['public/apple-touch-icon.png', 'public/apple-touch-icon-precomposed.png', 'src/app/apple-icon.png'] },
    { size: 192, outs: ['public/android-chrome-192x192.png'] },
    { size: 512, outs: ['public/android-chrome-512x512.png'] },
  ];

  for (const cfg of pngConfigs) {
    const buf = await sharp(src)
      .resize(cfg.size, cfg.size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png({ compressionLevel: 9 })
      .toBuffer();

    for (const out of cfg.outs) {
      fs.writeFileSync(out, buf);
      console.log(`Saved PNG ${cfg.size}x${cfg.size} -> ${out}`);
    }
  }

  // Create favicon.ico in both public/ and src/app/
  await createIco(src, [16, 32, 48], ['public/favicon.ico', 'src/app/favicon.ico']);

  // Write site.webmanifest
  const manifest = {
    name: "Digivigee API",
    short_name: "Digivigee",
    description: "Smart Messaging. Seamless Automation. Enterprise WhatsApp Business API Platform by Digivigee.",
    icons: [
      {
        src: "/android-chrome-192x192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any maskable"
      },
      {
        src: "/android-chrome-512x512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any maskable"
      }
    ],
    theme_color: "#059669",
    background_color: "#020617",
    display: "standalone",
    start_url: "/dashboard"
  };

  fs.writeFileSync('public/site.webmanifest', JSON.stringify(manifest, null, 2));
  console.log('Saved public/site.webmanifest');
}

generateAll().catch(console.error);
