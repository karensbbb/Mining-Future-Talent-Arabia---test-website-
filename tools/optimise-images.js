#!/usr/bin/env node
/*
 * Photo optimiser. Re-encodes the site photos so pages load fast, which
 * search engines measure (Core Web Vitals).
 *
 *   node tools/optimise-images.js
 *
 * For each PNG photo in assets/img it writes:
 *   assets/img/<name>.webp      up to 1920px wide, used by the pages
 *   assets/img/og/<name>.jpg    1200x630 crop, used for link previews
 *                               (LinkedIn and others do not all read WebP)
 *
 * Uses the Chrome that Puppeteer already installs, so there is no extra
 * image library to add. Re-run it whenever a photo changes.
 */
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

const ROOT = path.join(__dirname, '..');
const IMG = path.join(ROOT, 'assets', 'img');
const PHOTOS = ['open-pit-sunset', 'processing-plant-dusk', 'site-team-briefing', 'underground-decline'];

async function main() {
  fs.mkdirSync(path.join(IMG, 'og'), { recursive: true });
  const browser = await puppeteer.launch({ headless: true });
  const page = await browser.newPage();
  await page.setContent('<html><body></body></html>');

  for (const name of PHOTOS) {
    const src = path.join(IMG, name + '.png');
    const dataUrl = 'data:image/png;base64,' + fs.readFileSync(src).toString('base64');
    const out = await page.evaluate(async (url) => {
      const img = new Image();
      img.src = url;
      await img.decode();
      const encode = (w, h, sx, sy, sw, sh, type, q) => {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
        return c.toDataURL(type, q).split(',')[1];
      };
      const W = img.naturalWidth, H = img.naturalHeight;
      const scale = Math.min(1, 1920 / W);
      const webp = encode(Math.round(W * scale), Math.round(H * scale), 0, 0, W, H, 'image/webp', 0.8);
      // Cover crop to 1200x630 for link previews.
      const ratio = 1200 / 630;
      let sw = W, sh = W / ratio;
      if (sh > H) { sh = H; sw = H * ratio; }
      const og = encode(1200, 630, (W - sw) / 2, (H - sh) / 2, sw, sh, 'image/jpeg', 0.85);
      return { webp, og, w: Math.round(W * scale), h: Math.round(H * scale) };
    }, dataUrl);

    const webpPath = path.join(IMG, name + '.webp');
    const ogPath = path.join(IMG, 'og', name + '.jpg');
    fs.writeFileSync(webpPath, Buffer.from(out.webp, 'base64'));
    fs.writeFileSync(ogPath, Buffer.from(out.og, 'base64'));
    const kb = (p) => Math.round(fs.statSync(p).size / 1024) + ' KB';
    console.log(`${name}: ${kb(src)} png -> ${kb(webpPath)} webp (${out.w}x${out.h}), og ${kb(ogPath)}`);
  }
  await browser.close();
}

main().catch((e) => { console.error(e); process.exit(1); });
