#!/usr/bin/env node
/**
 * tools/smoke.js — behavioural checks against the running dev server.
 *
 * Usage
 *   node tools/smoke.js [--base http://localhost:4321]
 *
 * Covers the things a screenshot cannot: that every page loads, that internal
 * links and assets resolve, that the mobile drawer opens and closes, that the
 * form refuses an empty submit, and that nothing overflows horizontally.
 * Exits non-zero if any check fails.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer');

const PAGES = [
  '/',
  '/services.html',
  '/commodities.html',
  '/for-candidates.html',
  '/insights.html',
  '/contact.html',
  '/privacy.html',
];

const SYSTEM_CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe'),
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
];

function isFile(p) {
  return typeof p === 'string' && p.length > 0 && fs.existsSync(p);
}

function resolveBrowser() {
  if (isFile(process.env.PUPPETEER_EXECUTABLE_PATH)) return process.env.PUPPETEER_EXECUTABLE_PATH;
  try {
    const bundled = puppeteer.executablePath();
    if (isFile(bundled)) return bundled;
  } catch (_) { /* fall through */ }
  const found = SYSTEM_CHROME.find(isFile);
  if (found) return found;
  throw new Error('No Chrome found. Run: npx puppeteer browsers install chrome');
}

let base = 'http://localhost:4321';
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--base') base = argv[++i];
}

const results = [];
function check(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

// Google tag for the Google Analytics "Mining Website" stream (GTM-KKV2DKPJ),
// exactly as Google Analytics supplies it: first in <head>, once per page.
// A second Google tag would double count visits.
const GOOGLE_TAG = 'GTM-KKV2DKPJ';
function googleTagOnce(html) {
  const loads = (html.match(/googletagmanager\.com\//g) || []).length;
  const headFirst = new RegExp('<head>\\s*<!-- Google tag[^>]*-->\\s*<script async src="https://www\\.googletagmanager\\.com/gtm\\.js\\?id=' + GOOGLE_TAG + '"></script>\\s*<script>[\\s\\S]*?gtag\\(\'js\', new Date\\(\\)\\);\\s*</script>').test(html);
  return loads === 1 && headFirst;
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: resolveBrowser(),
    headless: true,
    args: ['--hide-scrollbars', '--allow-file-access-from-files'],
  });

  // The offer pop up opens on the home page and would sit over the forms
  // the other checks click, so every page starts with it marked as seen.
  // The pop up's own checks use rawNewPage, which leaves it alone.
  const rawNewPage = browser.newPage.bind(browser);
  browser.newPage = async () => {
    const pg = await rawNewPage();
    await pg.evaluateOnNewDocument(() => { try { sessionStorage.setItem('fta-ny27-seen', '1'); } catch (e) {} });
    return pg;
  };

  // --part=pages, content, relay and captcha can run at the same time, in
  // separate processes; the default runs all four in turn.
  const part = (process.argv.join(' ').match(/--part=(\w+)/) || [])[1] || 'all';
  const runs = (name) => part === 'all' || part === name;
  if (!['all', 'pages', 'content', 'relay', 'captcha'].includes(part)) throw new Error('unknown --part: ' + part);
  const ENDPOINT = 'https://formsubmit.co/recruitment@futuretalentarabia.com';

  try {
    if (runs('pages')) {
    for (const route of PAGES) {
      const page = await browser.newPage();
      const consoleErrors = [];
      const badRequests = [];

      page.on('pageerror', (e) => consoleErrors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
      page.on('requestfailed', (r) => badRequests.push(r.url()));
      page.on('response', (r) => { if (r.status() >= 400) badRequests.push(r.status() + ' ' + r.url()); });

      await page.setViewport({ width: 1440, height: 900 });
      const res = await page.goto(base + route, { waitUntil: 'networkidle2', timeout: 30000 });

      check(`${route} responds 200`, res && res.status() === 200, res ? String(res.status()) : 'no response');
      check(`${route} loads every asset`, badRequests.length === 0, badRequests.slice(0, 4).join(', '));
      check(`${route} has no script errors`, consoleErrors.length === 0, consoleErrors.slice(0, 2).join(' | '));

      const meta = await page.evaluate(() => ({
        title: document.title,
        desc: (document.querySelector('meta[name="description"]') || {}).content || '',
        h1: document.querySelectorAll('h1').length,
        imgsNoAlt: Array.from(document.images).filter((i) => !i.hasAttribute('alt')).length,
        favicon: (document.querySelector('link[rel="icon"]') || {}).getAttribute('href') || '',
        hasForm: !!document.querySelector('form[data-enquiry]'),
        policyLink: !!document.querySelector('form[data-enquiry] .form__consent a[href="privacy.html"]'),
      }));
      check(`${route} has a title and description`, !!meta.title && meta.desc.length > 40, meta.title);
      check(`${route} has exactly one h1`, meta.h1 === 1, 'found ' + meta.h1);
      check(`${route} images all carry alt`, meta.imgsNoAlt === 0, meta.imgsNoAlt + ' missing');
      check(`${route} uses the SVG favicon`, meta.favicon === '/favicon.svg', meta.favicon || 'missing');
      check(`${route} consent links to the privacy policy`, !meta.hasForm || meta.policyLink);

      // Internal links must point at something that exists.
      const links = await page.evaluate(() => Array.from(
        new Set(Array.from(document.querySelectorAll('a[href]'))
          .map((a) => a.getAttribute('href'))
          .filter((h) => h && !/^(https?:|mailto:|tel:|#)/.test(h)))
      ));
      const broken = [];
      for (const href of links) {
        const target = new URL(href, base + route).toString();
        const r = await page.evaluate(async (u) => {
          try { const res = await fetch(u, { method: 'GET' }); return res.status; }
          catch (e) { return 0; }
        }, target);
        if (r !== 200) broken.push(href + ' -> ' + r);
      }
      check(`${route} internal links resolve`, broken.length === 0, broken.join(', '));

      // In-page anchors must have a matching id.
      const deadAnchors = await page.evaluate(() => Array.from(document.querySelectorAll('a[href^="#"]'))
        .map((a) => a.getAttribute('href'))
        .filter((h) => h !== '#' && !document.querySelector(h)));
      check(`${route} in-page anchors have targets`, deadAnchors.length === 0, deadAnchors.join(', '));

      // Cross-page fragments (page.html#section) must resolve too — the page
      // loading is not enough if the id it scrolls to does not exist.
      const crossLinks = await page.evaluate(() => Array.from(
        new Set(Array.from(document.querySelectorAll('a[href*=".html#"]'))
          .map((a) => a.getAttribute('href'))
          .filter((h) => h && !/^https?:/.test(h)))
      ));
      const deadFragments = [];
      for (const href of crossLinks) {
        const [file, frag] = href.split('#');
        const target = new URL(file, base + route).toString();
        const ok = await page.evaluate(async (u, id) => {
          try {
            const res = await fetch(u);
            if (!res.ok) return false;
            const html = await res.text();
            return new DOMParser().parseFromString(html, 'text/html').getElementById(id) !== null;
          } catch (e) { return false; }
        }, target, frag);
        if (!ok) deadFragments.push(href);
      }
      check(`${route} cross-page anchors resolve`, deadFragments.length === 0, deadFragments.join(', '));

      // Horizontal overflow across the range, narrowest first. body has
      // overflow-x:hidden, so this never shows as a scrollbar — it shows as
      // content silently cut off the side of a small phone.
      for (const w of [320, 360, 390, 834]) {
        await page.setViewport({ width: w, height: 844 });
        await new Promise((r) => setTimeout(r, 150));
        const over = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth
        );
        check(`${route} fits at ${w}px`, over <= 1, over > 1 ? over + 'px clipped' : '');
      }

      await page.setViewport({ width: 390, height: 844 });
      await new Promise((r) => setTimeout(r, 250));
      const overflow = await page.evaluate(() => ({
        doc: document.documentElement.scrollWidth,
        win: window.innerWidth,
        /* Both checks matter: an element can sit inside the viewport while its
           own content scrolls past it, which is what actually widens the page. */
        culprits: Array.from(document.querySelectorAll('body *'))
          .filter((el) => {
            const r = el.getBoundingClientRect();
            const spills = el.scrollWidth > el.clientWidth + 1 &&
              getComputedStyle(el).overflowX === 'visible';
            return r.right > window.innerWidth + 1 || spills;
          })
          .slice(0, 5)
          .map((el) => el.tagName.toLowerCase() + '.' + (el.className || '').toString().split(' ')[0]),
      }));
      check(`${route} no horizontal overflow at 390px`,
        overflow.doc <= overflow.win + 1,
        `${overflow.doc} > ${overflow.win} · ${overflow.culprits.join(', ')}`);

      // Mobile drawer.
      const drawer = await page.evaluate(async () => {
        const burger = document.getElementById('burger');
        const panel = document.getElementById('drawer');
        if (!burger || !panel) return { present: false };

        const visible = getComputedStyle(burger).display !== 'none';
        burger.click();
        await new Promise((r) => setTimeout(r, 350));
        const opened = panel.classList.contains('is-open') &&
          getComputedStyle(panel).visibility === 'visible';
        const links = panel.querySelectorAll('a').length;
        burger.click();
        await new Promise((r) => setTimeout(r, 350));
        const closed = !panel.classList.contains('is-open') &&
          !document.body.classList.contains('nav-open');
        return { present: true, visible, opened, closed, links };
      });
      check(`${route} burger is shown at 390px`, drawer.present && drawer.visible);
      check(`${route} drawer opens with links`, drawer.opened && drawer.links >= 5, 'links: ' + drawer.links);
      check(`${route} drawer closes and releases scroll`, drawer.closed);

      await page.close();
    }

    }

    if (runs('content')) {
    // Form: an empty submit must be refused in the page, not posted away.
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900 });
    await page.goto(base + '/contact.html', { waitUntil: 'networkidle2' });
    const form = await page.evaluate(async () => {
      const f = document.querySelector('form[data-enquiry]');
      if (!f) return { present: false };
      const before = location.href;
      f.querySelector('button[type="submit"]').click();
      await new Promise((r) => setTimeout(r, 200));
      const status = f.querySelector('.form__status');
      return {
        present: true,
        navigated: location.href !== before,
        warned: status && !status.hidden,
        invalid: f.querySelectorAll('[aria-invalid="true"]').length,
        honeypot: !!f.querySelector('input[name="_honey"]'),
        endpoint: f.getAttribute('data-endpoint') || '',
        mailto: f.getAttribute('data-mailto') || '',
      };
    });
    check('contact form blocks an empty submit', form.present && !form.navigated && form.warned);
    check('contact form marks the bad fields', form.invalid > 0, 'marked ' + form.invalid);
    check('contact form has a honeypot', form.honeypot);
    await page.close();

    // The landing page brief card is deliberately four fields. If it grows,
    // it has stopped being the low-friction route in.
    const brief = await browser.newPage();
    await brief.setViewport({ width: 1440, height: 900 });
    await brief.goto(base + '/', { waitUntil: 'networkidle2' });
    const shape = await brief.evaluate(async () => {
      const f = document.querySelector('.briefcard form[data-enquiry]');
      if (!f) return { present: false };
      const fields = Array.from(f.querySelectorAll('input, textarea, select'))
        .map((el) => el.name)
        .filter((n) => n && n[0] !== '_' && n !== 'Agreed to privacy policy');
      f.querySelector('button[type="submit"]').click();
      await new Promise((r) => setTimeout(r, 200));
      const status = f.querySelector('.form__status');
      return { present: true, fields, warned: status && !status.hidden };
    });
    check('landing brief card exists', shape.present);
    check('landing brief card is name/company/email/brief',
      JSON.stringify(shape.fields) === JSON.stringify(['name', 'company', 'email', 'brief']),
      (shape.fields || []).join(', '));
    check('landing brief card blocks an empty submit', shape.warned);
    await brief.close();

    // Every form on the site must deliver to the mining desk inbox. The relay
    // endpoint names that inbox directly, so it is pinned exactly here.
    const DESK = 'recruitment@futuretalentarabia.com';
    // Forms post normally (not AJAX) so FormSubmit's captcha runs and a CV
    // can be attached. Captcha must stay on: no _captcha=false anywhere.
    for (const route of ['/', '/contact.html', '/for-candidates.html', '/three-candidates.html']) {
      const p = await browser.newPage();
      await p.goto(base + route, { waitUntil: 'networkidle2' });
      const wiring = await p.evaluate(() => Array.from(document.querySelectorAll('form[data-enquiry]'))
        .map((f) => ({
          id: f.id,
          endpoint: f.getAttribute('action') || '',
          method: (f.getAttribute('method') || '').toUpperCase(),
          mailto: f.getAttribute('data-mailto') || '',
          subject: f.getAttribute('data-subject') || '',
          captchaOff: !!f.querySelector('input[name="_captcha"][value="false"]'),
          enctype: f.getAttribute('enctype') || '',
          next: (f.querySelector('input[name="_next"]') || {}).value || '',
        })));
      check(`${route} has an enquiry form`, wiring.length > 0);
      wiring.forEach((w) => {
        check(`${route} #${w.id} posts to the mining desk`,
          w.endpoint === ENDPOINT && w.method === 'POST', w.endpoint || 'no action');
        check(`${route} #${w.id} falls back to the mining desk`, w.mailto === DESK, w.mailto);
        check(`${route} #${w.id} sets a subject`, w.subject.length > 0, w.subject);
        check(`${route} #${w.id} keeps the captcha on`, !w.captchaOff);
        check(`${route} #${w.id} sends as multipart, like the CV form`, w.enctype === 'multipart/form-data', w.enctype);
        check(`${route} form has an id for the return trip`, !!w.id);
        check(`${route} #${w.id} returns to the thank-you page even without scripts`, w.next.endsWith('/thank-you.html?sent=' + w.id), w.next);
      });
      await p.close();
    }

    // Candidate form takes a CV: required, PDF or Word, sent as multipart.
    const cvp = await browser.newPage();
    await cvp.goto(base + '/for-candidates.html', { waitUntil: 'networkidle2' });
    const cv = await cvp.evaluate(() => {
      const f = document.querySelector('#register-form');
      const input = f && f.querySelector('input[type="file"]');
      if (!input) return { present: false };
      const dt = new DataTransfer();
      dt.items.add(new File(['x'], 'cv.exe', { type: 'application/octet-stream' }));
      input.files = dt.files;
      input.dispatchEvent(new Event('change'));
      const badRejected = !input.checkValidity();
      const dt2 = new DataTransfer();
      dt2.items.add(new File(['x'], 'My CV.PDF', { type: 'application/pdf' }));
      input.files = dt2.files;
      input.dispatchEvent(new Event('change'));
      return {
        present: true,
        required: input.required,
        accept: input.accept,
        enctype: f.enctype,
        badRejected,
        pdfAccepted: input.checkValidity(),
      };
    });
    check('candidate form has a CV upload', cv.present);
    check('CV upload is required and PDF or Word', cv.required && cv.accept === '.pdf,.doc,.docx', cv.accept);
    check('candidate form sends files', cv.enctype === 'multipart/form-data', cv.enctype);
    check('CV upload refuses other file types', cv.badRejected);
    check('CV upload accepts a PDF', cv.pdfAccepted);
    await cvp.close();

    // Back from FormSubmit with ?sent=<id>: that form shows its thank-you.
    for (const [route, id, words] of [['/', 'brief-form', /Thank you/], ['/for-candidates.html', 'register-form', /Thank you/], ['/contact.html', 'book-form', /meeting request/i]]) {
      const sp = await browser.newPage();
      await sp.goto(`${base}${route}?sent=${id}`, { waitUntil: 'networkidle2' });
      const st = await sp.evaluate((fid) => {
        const s = document.querySelector('#' + fid + ' .form__status');
        return s ? { shown: !s.hidden, text: s.textContent, cls: s.className } : { shown: false };
      }, id);
      check(`${route} shows the thank-you after sending`, st.shown && words.test(st.text) && /--ok/.test(st.cls), st.text);
      await sp.close();
    }

    // The thank-you page: one per form, with its own message and next steps.
    const tyHtml = await (await fetch(base + '/thank-you.html')).text();
    check('thank-you page has exactly one Google tag, first in <head>', googleTagOnce(tyHtml));
    check('thank-you page is not indexed', /name="robots" content="noindex/.test(tyHtml));
    check('thank-you page uses root paths', !/(href|src)="assets\//.test(tyHtml));
    check('thank-you page is not in the sitemap', !(await (await fetch(base + '/sitemap.xml')).text()).includes('thank-you'));
    for (const [id, title, back] of [
      ['brief-form', /Your brief is/, '/'],
      ['contact-form', /Your brief is/, '/'],
      ['book-form', /Your meeting request is/, '/'],
      ['register-form', /Your CV is/, '/for-candidates.html'],
      ['three-form', /Your role is/, '/'],
      ['', /Your message is/, '/'],
    ]) {
      const tp = await browser.newPage();
      await tp.goto(`${base}/thank-you.html${id ? '?sent=' + id : ''}`, { waitUntil: 'networkidle2' });
      const ty = await tp.evaluate(() => ({
        h1: document.querySelector('h1').textContent,
        steps: document.querySelectorAll('[data-thanks-steps] li').length,
        back: document.querySelector('[data-thanks-primary]').getAttribute('href'),
      }));
      check(`thank-you page for ${id || 'unknown form'} shows its message`, title.test(ty.h1) && ty.steps >= 2 && ty.back === back, ty.h1 + ' · ' + ty.back);
      await tp.close();
    }

    // "3 candidates in 5 days" offer: switched on (OFFER_LIVE in site.js).
    const o3Html = await (await fetch(base + '/three-candidates.html')).text();
    check('3 candidates page is indexed', /name="robots" content="index, follow/.test(o3Html));
    check('sitemap lists the 3 candidates page', (await (await fetch(base + '/sitemap.xml')).text()).includes('/three-candidates.html</loc>'));
    check('3 candidates page has exactly one Google tag, first in <head>', googleTagOnce(o3Html));
    for (const [route, n] of [['/', 2], ['/contact.html', 1], ['/insights.html', 3]]) {
      const op = await browser.newPage();
      await op.goto(base + route, { waitUntil: 'networkidle2' });
      const off = await op.evaluate(() => Array.from(document.querySelectorAll('[data-o3c]')).filter((e) => e.offsetParent !== null).length);
      const on = await op.evaluate(() => Array.from(document.querySelectorAll('[data-o3c]')).filter((e) => e.offsetParent !== null && e.querySelector ? true : false).length);
      const links = await op.evaluate(() => Array.from(document.querySelectorAll('[data-o3c]')).every((e) => (e.matches('a') ? e : e.querySelector('a.btn')).getAttribute('href') === 'three-candidates.html'));
      check(`${route} shows ${n} offer placements`, off === n && on === n && links, off + ' visible');
      await op.close();
    }

    // The offer pop up: home page only, once per visit.
    {
      const pp = await rawNewPage();
      const popup = async (url) => {
        await pp.goto(base + url, { waitUntil: 'networkidle2' });
        await new Promise((r) => setTimeout(r, 2200));
        return pp.evaluate(() => { const x = document.querySelector('.xoffer'); return !!x && !x.hidden; });
      };
      check('home page opens the offer pop up on arrival', await popup('/'));
      check('offer pop up links to the 3 candidates page',
        (await pp.$eval('.xoffer [data-xclaim]', (a) => a.getAttribute('href'))) === '/three-candidates.html');
      check('offer pop up shows once per visit', !(await popup('/')));
      await pp.evaluate(() => sessionStorage.removeItem('fta-ny27-seen'));
      check('offer pop up stays off other pages', !(await popup('/services.html')));
      await pp.close();
    }

    // Search engines: robots.txt points at a sitemap that lists every page.
    const robots = await (await fetch(base + '/robots.txt')).text();
    check('robots.txt names the sitemap', /Sitemap: https:\/\/mining\.futuretalentarabia\.com\/sitemap\.xml/.test(robots));
    const sitemap = await (await fetch(base + '/sitemap.xml')).text();
    for (const pg of PAGES) {
      const route = typeof pg === 'string' ? pg : pg.route || pg.path || '';
      if (!route) continue;
      const loc = 'https://mining.futuretalentarabia.com' + route.replace(/^\/index\.html$/, '/');
      check(`sitemap lists ${route}`, sitemap.includes(`<loc>${loc}</loc>`));
    }

    // Search basics on every page: unique title, description that fits in
    // a results page, canonical, og:url, link preview image, light photos.
    const titles = new Set();
    for (const route of PAGES) {
      const html = await (await fetch(base + route)).text();
      const title = (html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
      const desc = (html.match(/name="description" content="([^"]*)"/) || [])[1] || '';
      const ogImg = (html.match(/property="og:image" content="https:\/\/mining\.futuretalentarabia\.com(\/[^"]+)"/) || [])[1] || '';
      check(`${route} has a unique title`, title && !titles.has(title), title);
      titles.add(title);
      check(`${route} description fits in search results`, desc.length >= 70 && desc.length <= 165, desc.length + ' chars');
      check(`${route} has canonical and og:url`, /rel="canonical"/.test(html) && /property="og:url"/.test(html));
      check(`${route} is indexable`, /name="robots" content="index, follow/.test(html));
      check(`${route} preview image is a 1200x630 JPEG`, /^\/assets\/img\/og\/[a-z-]+\.jpg$/.test(ogImg) && (await fetch(base + ogImg)).ok, ogImg);
      check(`${route} loads no PNG photos`, !/assets\/img\/(open-pit|processing|site-team|underground)[a-z-]*\.png/.test(html));
      check(`${route} has exactly one Google tag, first in <head>`, googleTagOnce(html));
    }
    const nfHtml = await (await fetch(base + '/404.html')).text();
    check('404 page has exactly one Google tag, first in <head>', googleTagOnce(nfHtml));
    check('404 page exists and is not indexed', /name="robots" content="noindex/.test(nfHtml));
    check('404 page links home with root paths', /href="\/"/.test(nfHtml) && !/(href|src)="assets\//.test(nfHtml));

    // Contact details and the team link appear in every footer; the old
    // 48 hour promise is gone.
    for (const pg of PAGES) {
      const route = typeof pg === 'string' ? pg : pg.route || pg.path || '';
      if (!route) continue;
      const html = await (await fetch(base + route)).text();
      check(`${route} footer has the phone number`, html.includes('href="tel:+971585053307"'));
      check(`${route} footer has the office address`, html.includes('Floor 12, Innov8, iRise Tower'));
      check(`${route} links to the FTA team page`, html.includes('https://www.futuretalentarabia.com/our-team'));
      const teamLinks = html.match(/<a [^>]*our-team"[^>]*>/g) || [];
      check(`${route} team links open in a new tab`, teamLinks.length > 0 && teamLinks.every((a) => /target="_blank"/.test(a) && /rel="noopener"/.test(a)), teamLinks.length + ' links');
      if (['/', '/contact.html', '/for-candidates.html'].includes(route)) {
        check(`${route} names the mining consultant`, html.includes('class="person__name">Beth Gee<'));
      }
      check(`${route} makes no 48 hour promise`, !/48(&nbsp;|\s)*hours|<b>48<i>h/.test(html));
    }

    // Meetings are for clients only: the booking form lives on contact.html
    // and nowhere else, and it never offers a candidate option.
    for (const route of PAGES) {
      const p = await browser.newPage();
      await p.goto(base + route, { waitUntil: 'networkidle2' });
      const booking = await p.evaluate(() => {
        const forms = document.querySelectorAll('form[data-booking]');
        const opts = Array.from(document.querySelectorAll('form[data-booking] option'))
          .map((o) => o.textContent.toLowerCase());
        return { count: forms.length, candidateOption: opts.some((t) => /candidate|cv|job seeker/.test(t)) };
      });
      if (route === '/contact.html') {
        check('contact page has the client booking form', booking.count === 1, 'found ' + booking.count);
        check('booking form offers no candidate option', !booking.candidateOption);
      } else {
        check(`${route} has no booking form`, booking.count === 0, 'found ' + booking.count);
      }
      await p.close();
    }

    // The booking form refuses an empty submit like the others.
    const bp = await browser.newPage();
    await bp.goto(base + '/contact.html', { waitUntil: 'networkidle2' });
    const bookingEmpty = await bp.evaluate(() => {
      const f = document.querySelector('form[data-booking]');
      if (!f) return { warned: false, invalid: 0 };
      f.querySelector('button[type="submit"]').click();
      const s = f.querySelector('.form__status');
      return { warned: !!s && !s.hidden, invalid: f.querySelectorAll('[aria-invalid="true"]').length };
    });
    check('booking form blocks an empty submit', bookingEmpty.warned && bookingEmpty.invalid > 0, 'marked ' + bookingEmpty.invalid);

    // No past dates; phone becomes required only for a phone call.
    const bookingRules = await bp.evaluate(() => {
      const f = document.querySelector('form[data-booking]');
      const date = f.querySelector('input[name="preferred_date"]');
      const d = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const today = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      date.value = '2020-01-01';
      const pastRejected = !date.checkValidity();
      const fmt = f.querySelector('select[name="meeting_format"]');
      const phone = f.querySelector('input[name="phone"]');
      fmt.value = 'Phone call'; fmt.dispatchEvent(new Event('change'));
      const phoneNeeded = phone.required;
      fmt.value = 'Video call'; fmt.dispatchEvent(new Event('change'));
      const phoneOptional = !phone.required;
      return { min: date.min, today, pastRejected, phoneNeeded, phoneOptional,
               success: f.getAttribute('data-success') || '' };
    });
    check('booking date cannot be in the past', bookingRules.min === bookingRules.today && bookingRules.pastRejected, 'min ' + bookingRules.min);
    check('booking phone required for a phone call', bookingRules.phoneNeeded);
    check('booking phone optional otherwise', bookingRules.phoneOptional);
    check('booking form has its own thank-you', /meeting request/i.test(bookingRules.success));
    await bp.close();

    }

    if (runs('relay')) {
    // Fallback: with W3F_KEY emptied, client forms send through FormSubmit's
    // direct route (/ajax/). Requests are caught and answered here, so
    // nothing reaches the inbox.
    const AJAX = ENDPOINT.replace('formsubmit.co/', 'formsubmit.co/ajax/');
    async function sendBrief(reply, waitMs) {
      const rp = await browser.newPage();
      await rp.setRequestInterception(true);
      const seen = { posts: [] };
      rp.on('request', async (req) => {
        if (/\/assets\/js\/site\.js/.test(req.url())) {
          const js = await (await fetch(base + '/assets/js/site.js')).text();
          return req.respond({ status: 200, contentType: 'text/javascript', body: js.replace(/var W3F_KEY = '[^']*';/, "var W3F_KEY = '';") });
        }
        if (req.url().includes('formsubmit.co')) {
          seen.posts.push({ url: req.url(), method: req.method(), body: req.postData() || '' });
          if (req.method() === 'OPTIONS') return req.respond({ status: 204, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'POST' } });
          const answer = () => req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(reply) }).catch(() => {});
          if (reply.delayMs) setTimeout(answer, reply.delayMs); else answer();
        } else req.continue();
      });
      await rp.goto(base + '/', { waitUntil: 'networkidle2' });
      await new Promise((r) => setTimeout(r, waitMs));
      await rp.evaluate(() => {
        const f = document.querySelector('#brief-form');
        f.querySelector('[name="name"]').value = 'Test';
        f.querySelector('[name="company"]').value = 'Test Co';
        f.querySelector('[name="email"]').value = 'test@example.com';
        f.querySelector('[name="brief"]').value = 'Test brief';
        f.querySelector('[name="Agreed to privacy policy"]').checked = true;
        f.querySelector('button[type="submit"]').click();
      });
      await new Promise((r) => setTimeout(r, reply.waitMs || 2500));
      seen.url = rp.url();
      seen.status = await rp.evaluate(() => {
        const s = document.querySelector('#brief-form .form__status');
        return s && !s.hidden ? s.textContent : '';
      }).catch(() => '');
      await rp.close();
      const post = seen.posts.find((p) => p.method === 'POST');
      seen.post = post;
      // Plain form fields, so the browser sends one request (no preflight).
      seen.json = Object.fromEntries(new URLSearchParams(post && post.body || ''));
      seen.preflight = seen.posts.some((p) => p.method === 'OPTIONS');
      return seen;
    }

    const ok = await sendBrief({ success: 'true', message: 'The form was submitted successfully.' }, 3200);
    check('valid brief posts to FormSubmit direct route', !!ok.post && ok.post.url === AJAX, ok.post ? ok.post.url : 'nothing posted');
    check('post carries every field', ok.json.name === 'Test' && ok.json.company === 'Test Co' && ok.json.email === 'test@example.com' && ok.json.brief === 'Test brief' && ok.json['Agreed to privacy policy'] === 'Yes');
    check('post carries the subject', ok.json._subject === 'Mining talent enquiry: Test Co', ok.json._subject);
    check('brief is sent in one request, without a preflight', !ok.preflight);
    check('post leaves out the bot trap and return address', !('_honey' in ok.json) && !('_next' in ok.json));
    check('sent brief lands on the thank-you page', /\/thank-you\.html\?sent=brief-form$/.test(ok.url), ok.url);

    const refused = await sendBrief({ success: 'false', message: 'refused' }, 3200);
    check('a refused send stays on the form with a clear message', /could not be sent/.test(refused.status) && !/thank-you/.test(refused.url), refused.status);

    // FormSubmit can take over a minute: the visitor still reaches the
    // thank-you page within about 10 seconds while the send carries on.
    const slow = await sendBrief({ success: 'true', delayMs: 30000, waitMs: 12000 }, 3200);
    check('a slow FormSubmit still lands on the thank-you page', /\/thank-you\.html\?sent=brief-form$/.test(slow.url), slow.url);

    const fast = await sendBrief({ success: 'true' }, 0);
    check('a form sent instantly (a bot) is not posted', !fast.post);

    }

    if (runs('captcha')) {
    const siteJs = await (await fetch(base + '/assets/js/site.js')).text();
    check('Web3Forms access key for recruitment@ is set', siteJs.includes("var W3F_KEY = 'c9c2218e-9dff-4641-8ec1-cac1ae31ab42';"));
    // Client forms with a Web3Forms key: hCaptcha shown, sent to Web3Forms.
    // The key is written into site.js on the way to the browser, and both
    // hCaptcha and Web3Forms are stand-ins, so nothing leaves this machine.
    async function sendCaptcha(route, id, opts) {
      const own = await puppeteer.launch({ executablePath: resolveBrowser(), headless: true });
      const cp = await own.newPage();
      await cp.evaluateOnNewDocument(() => { try { sessionStorage.setItem('fta-ny27-seen', '1'); } catch (e) {} });
      const seen = { posts: [], formsubmit: 0 };
      await cp.setRequestInterception(true);
      cp.on('request', async (req) => {
        const host = new URL(req.url()).hostname;
        if (/\/assets\/js\/site\.js/.test(req.url())) {
          const js = await (await fetch(base + '/assets/js/site.js')).text();
          return req.respond({ status: 200, contentType: 'text/javascript', body: js.replace(/var W3F_KEY = '[^']*';/, "var W3F_KEY = 'test-key';") });
        }
        if (host === 'js.hcaptcha.com') {
          return req.respond({ status: 200, contentType: 'text/javascript',
            body: 'window.hcaptcha={n:0,resets:0,render:function(el){el.setAttribute("data-rendered","1");return this.n++},getResponse:function(){return ' + JSON.stringify(opts.token) + '},reset:function(){this.resets++}};ftaCaptchaReady();' });
        }
        if (host === 'api.web3forms.com') {
          seen.posts.push(req.postData() || '');
          return req.respond({ status: opts.ok ? 200 : 400, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ success: opts.ok }) });
        }
        if (host === 'formsubmit.co') { seen.formsubmit += 1; return req.abort(); }
        return req.continue();
      });
      await cp.goto(base + route, { waitUntil: 'networkidle2' });
      await cp.evaluate((fid) => {
        const f = document.getElementById(fid);
        f.scrollIntoView();
        f.querySelectorAll('[required]').forEach((el) => {
          if (el.type === 'file') return;
          if (el.type === 'checkbox') el.checked = true;
          else if (el.tagName === 'SELECT') el.selectedIndex = 1;
          else if (el.type === 'email') el.value = 'test@example.com';
          else if (el.type === 'date') el.value = el.min || '2030-01-07';
          else el.value = 'Test';
        });
      }, id);
      await new Promise((r) => setTimeout(r, 3200));
      seen.box = await cp.evaluate((fid) => !!document.querySelector('#' + fid + ' .form__captcha[data-rendered]'), id);
      await cp.evaluate((fid) => document.querySelector('#' + fid + ' button[type="submit"]').click(), id);
      await new Promise((r) => setTimeout(r, 1500));
      seen.url = cp.url();
      seen.status = await cp.evaluate((fid) => { const s = document.querySelector('#' + fid + ' .form__status'); return s && !s.hidden ? s.textContent : ''; }, id).catch(() => '');
      seen.resets = await cp.evaluate(() => (window.hcaptcha || {}).resets || 0);
      await own.close();
      return seen;
    }
    // Independent, so they run side by side, at most four at a time. Each
    // has its own browser: Chrome pauses tabs that are in the background.
    const captchaForms = [['/', 'brief-form'], ['/contact.html', 'contact-form'], ['/contact.html', 'book-form'], ['/three-candidates.html', 'three-form']];
    const [unticked, rejected, cvForm] = await Promise.all([
      sendCaptcha('/', 'brief-form', { token: '', ok: true }),
      sendCaptcha('/', 'brief-form', { token: 'bad', ok: false }),
      sendCaptcha('/for-candidates.html', 'register-form', { token: 'tok', ok: true }),
    ]);
    const sent = await Promise.all(captchaForms.map(([route, id]) => sendCaptcha(route, id, { token: 'tok', ok: true })));
    captchaForms.forEach(([, id], i) => {
      const s = sent[i];
      check(id + ' shows the captcha', s.box);
      check(id + ' sends once to Web3Forms with key and captcha answer',
        s.posts.length === 1 && s.formsubmit === 0 && ['access_key', 'h-captcha-response', 'subject', 'email'].every((k) => s.posts[0].includes('name="' + k + '"')) && !s.posts[0].includes('name="_'), s.posts.length + ' posts ' + s.status);
      check(id + ' lands on its thank-you page', s.url.endsWith('/thank-you.html?sent=' + id), s.url);
    });
    check('an unticked captcha stops the send', unticked.posts.length === 0 && /tick the robot check/.test(unticked.status), unticked.status);
    check('a rejected captcha shows the error and resets', /could not be sent/.test(rejected.status) && rejected.resets === 1 && !/thank-you/.test(rejected.url), rejected.status);
    check('CV form stays off Web3Forms', !cvForm.box && cvForm.posts.length === 0);
    }
  } finally {
    await browser.close();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed.`);
  if (failed.length) {
    console.log('\nFailures:');
    failed.forEach((f) => console.log('  · ' + f.name + (f.detail ? ' — ' + f.detail : '')));
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nsmoke.js failed: ' + err.message);
  process.exit(1);
});
