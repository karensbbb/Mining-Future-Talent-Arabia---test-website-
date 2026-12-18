# MINING @ Future Talent Arabia

The mining and metals practice site: a landing page plus five inner pages, built
as plain static HTML/CSS/JS with no build step. Open any `.html` file directly or
serve the folder.

## Running it

```bash
npm run serve     # http://localhost:4321
npm test          # 342 behavioural checks against the running server
npm run copy      # house style: no dashes, British English, in all visible copy
npm run shot -- http://localhost:4321/ --all --scale 1
```

`npm test` needs the server running in another terminal. It checks that every
page loads, that links and assets resolve, that the mobile drawer opens and
closes, that nothing is clipped between 320px and 1440px, that the forms refuse
an empty submit, and that every form still points at the mining desk address.

## Pages

| File | Purpose |
| --- | --- |
| `index.html` | Landing page: hero, **regions** (Saudi Arabia, UAE: Fujairah & Ras Al Khaimah, Oman, Africa), proof, mandate, commitments, capabilities, commodities, employers, disciplines, lifecycle, nationalisation, candidates, process, FAQ, enquiry form, insights |
| `services.html` | The seven services in detail, plus the engagement stages |
| `commodities.html` | Commodity-by-commodity coverage with anchors (`#gold`, `#phosphate`, …) |
| `for-candidates.html` | Candidate path — what registering gets you, disciplines, registration form, candidate FAQ |
| `contact.html` | Enquiry form, what happens next, direct contact details |
| `insights.html` | Three long-form market briefs with anchors (`#salary-guide`, `#saudization`, `#rampup`) |

## Files

```
assets/css/site.css        design tokens, primitives, and the v1 sections kept from the old build
assets/css/components.css  the conversion layer added in v2 (nav drawer, forms, cards, inner pages)
assets/js/site.js          header state, mobile drawer, reveal, counters, form handling, FAQ accordion
tools/serve.js             static dev server
tools/smoke.js             behavioural test suite
tools/copycheck.js         house style check: no dash characters (em, en or hyphen) and no
                           American spellings anywhere a visitor can read
tools/screenshot.js        deterministic screenshots via Puppeteer
tools/optimise-images.js   re-encodes the photos to WebP (pages) and 1200x630 JPEG (link previews); re-run after changing a photo
404.html                   branded page not found page; GitHub Pages serves it for any missing URL
archive/                   the previous single-page build. NOT the live site — it still
                           has the old STAGE 01-05 labels and no lifecycle buttons.
```

Header and footer markup is duplicated per page rather than templated. If you
change navigation, change it in all six files — `npm test` will catch broken
links but not a missing menu item.

---

## Forms — where enquiries go

There are four, and they are deliberately different lengths:

| Form | Where | Fields |
| --- | --- | --- |
| **Brief card** | `index.html` — split-panel card, photo left, fields right | Name, Company, Email address, Brief |
| **Detailed brief** | `contact.html` | Name, email, phone, company, enquiry type, service, commodity, location, timing, message |
| **Meeting request** | `contact.html#book-form`, employers only | Name, work email, company, booking as, format, phone (required for a phone call), date (today or later), GST time window, topic |
| **Candidate registration** | `for-candidates.html` | Name, email, phone, discipline, experience, location, arrangement, commodities, message, **CV file** (PDF or Word, up to 5 MB, required) |

The landing page one is short on purpose — it is the low-friction route in, and
it links across to the detailed form for anyone who wants to give full context
up front. `npm test` asserts it stays at those four fields.

All of them deliver to **recruitment@futuretalentarabia.com**.

**Client forms** (`brief-form`, `contact-form`, `book-form`, `three-form`)
send through **Web3Forms** (free plan, 250 submissions a month) with an
**hCaptcha** box that `site.js` adds above the send button. Web3Forms checks
the captcha before delivering. The access key is `W3F_KEY` in `site.js`; it is
meant to be public. hCaptcha must be selected as the spam protection in the
form's settings at app.web3forms.com, or the captcha is shown but not enforced.
Emptying `W3F_KEY` sends these forms back through FormSubmit, without a captcha.

**The CV form** (`register-form`) stays on **FormSubmit**, because attachments
need Web3Forms' paid plan. The notes below describe that FormSubmit route.

The markup of every form is the same:

```html
<form id="brief-form" data-enquiry
      action="https://formsubmit.co/recruitment@futuretalentarabia.com" method="POST"
      data-mailto="recruitment@futuretalentarabia.com"
      data-subject="Mining talent enquiry">
```

- `action`: FormSubmit's alias for the inbox. The form posts there normally
  (not in the background), so FormSubmit shows its **captcha** before
  delivering. That is the spam protection; do not add `_captcha=false`. A
  normal post is also what lets the candidate form carry a CV file; FormSubmit's
  background (AJAX) route supports neither.
- `id`: `site.js` sets `_next` to `/thank-you.html?sent=<id>`, so after the
  captcha the visitor lands on the thank-you page, which shows the message and
  next steps for that form (the copy lives in the `thanks()` block of `site.js`).
  Google Analytics counts `generate_lead` on any address containing `sent=`.
- `data-mailto`: used only if a form has no `action`; `site.js` then opens a
  prefilled mail draft to that address.
- `data-subject`: the subject line the desk will see (sent as `_subject`).

Each form also carries a honeypot (`_honey`), which FormSubmit drops as spam.

### Activation

The CV form posts to `https://formsubmit.co/recruitment@futuretalentarabia.com`.
The inbox is named in the endpoint (it is already public in every footer), so
there is no doubt where submissions go. On 9 December 2026 this replaced the
hashed alias `02d130beabb92543c96ec571fce3949e`: FormSubmit accepted posts to
the alias but showed no captcha, ignored `_next` and nothing reached the inbox.

The first post to the address makes FormSubmit email an activation link to
recruitment@futuretalentarabia.com (check Junk and the Microsoft 365
quarantine for `formsubmit.co`). Click **Activate Form** once and every later
submission is delivered. `npm test` pins this endpoint in `tools/smoke.js`.

### If you would rather not use a third-party relay

Submissions pass through Web3Forms or formsubmit.co, which means enquiry contents transit a
third party. Given the confidentiality commitment this site makes, you may
prefer not to. Swapping is a one-line change per form: replace the
`action` value with any handler that accepts a `multipart/form-data` POST
and returns 2xx:

- your own mail handler on the site's hosting;
- your ATS or CRM's inbound webhook;
- Formspree or Basin, if you want an account-backed service.

`npm test` asserts that every form on the site points at the desk address — it
will fail loudly if a form is ever wired somewhere else.

---

## Before this goes live

### The figures on the page

Two kinds of number appear, and they are not the same thing:

**Sector data**: the hero stat strip and the Regions cards on the landing
page. Every figure is dated and links to its source (government, regulator,
USGS or company release). Review them at least every six months, and only
add a figure you can link to a credible source. Not a claim about FTA.

**Service commitments** — the employer image chips (`4` business days to first longlist, `14`
disciplines, `6` GCC markets) and the four process SLA chips (response within 1
business day · first longlist in 4 business days · shortlist inside 10 working days ·
tracked to your start date). These state what the desk undertakes to do, not
past performance. The SLA chips appear on three pages — `index.html`,
`services.html` and `contact.html` — so change all three together.

The FAQ's commercial answers (fee model, replacement guarantee) should track
your terms of business.

**No awards, client logos, testimonials or placement counts appear anywhere on
this site.** If you add them later the slots are ready: `.trust__track` takes
logo images in place of the wordmarks (keep the list duplicated so the marquee
loops), `.proofcard` takes awards or testimonials as-is, and both `.chip` and
`.strip__fig` support `data-count` for the count-up animation.

### Other launch items

- Canonical URLs, Open Graph tags and JSON-LD breadcrumbs point at `https://mining.futuretalentarabia.com/`, served by GitHub Pages from the `main` branch. Keep the root `CNAME` file tracked to bind that domain. If the address changes, update `CNAME` and re-run the search for `mining.futuretalentarabia.com` across the HTML.
- A scalable SVG browser favicon is now wired across the live pages. The existing logo PNG remains the Apple touch icon; replace it with a square touch-icon asset if a dedicated iOS icon is required.
- The LinkedIn URL in the footer matches the one on futuretalentarabia.com/contact-us.
- Phone (+971 58 505 3307) and office address (Floor 12, Innov8, iRise Tower, Al Barsha, Dubai) are in every footer, on the contact page and in the JSON-LD. They were taken from futuretalentarabia.com/contact-us; change them everywhere if that page changes.
- Every footer links to the team page on the main site (futuretalentarabia.com/our-team). The return link, from the main site to this one, has to be added in the main site's own editor.
- `robots.txt` and `sitemap.xml` are at the root. Add a page to the site, add it to the sitemap; `npm test` checks every page is listed. Submit the sitemap in Google Search Console once the domain is verified there.
- Search: every page has a unique title, a description under 165 characters, canonical, Open Graph and Twitter tags, and `robots` set to index. The home page carries EmploymentAgency and WebSite structured data linking this site to futuretalentarabia.com, LinkedIn and Beth Gee. `npm test` checks all of this.
- Photos load as WebP (about 90% smaller than the PNG originals, which stay in `assets/img` and `FTA_BRAND_ASSETS`). Change a photo by replacing the PNG and running `node tools/optimise-images.js`.
- `privacy.html` is linked from the site footer and all enquiry consent labels. Before launch, have FTA review its responsible legal entity, applicable privacy requirements, Web3Forms, hCaptcha and FormSubmit terms, data-transfer details and retention practices.

---

## What changed from the previous build

The old single page is in `archive/index-v1.html`. It was well-made but was a
brochure, not a site that converts. The gaps it had:

1. **No mobile navigation.** The nav was hidden below 62rem with nothing in its place — the site was unnavigable on a phone. Now a full drawer.
2. **No form.** A `mailto:` link was the only way to make contact.
3. **No candidate path.** Entirely client-facing; half the audience had nowhere to go.
4. **No proof layer.** Nothing about FTA's own credibility.
5. **No commodity coverage**, the most obvious mining-specific SEO and qualification surface.
6. **No process or service levels** — nothing answering "what happens after I contact you".
7. **No FAQ**, which is where objections and long-tail search both live.
8. **Thin SEO** — no Open Graph, no Twitter card, no structured data, no canonical.
9. **One CTA type.** No separation of hire / apply / consult intents.
10. **No inner pages** at all, so no room for depth.

All ten are addressed. The palette, typography and the strongest v1 sections
(disciplines, lifecycle, Saudization) were kept.

## Sources for the home page figures

The stats strip on the home page shows no sources on the site (removed
9 December 2026 at FTA's request). Keep them here and recheck them at least
every six months:

- Saudi Ministry of Industry & Mineral Resources: https://argaam.com/en/article/articledetail/id/1696909
- Stevin Rock (July 2026): https://cfloworld.com/news-events/news/2026/jul/cflo-secures-major-order-from-stevin-rock-ras-al-khaimah/
- Oman Ministry of Energy & Minerals (May 2026): https://www.omanobserver.om/article/1189574/business/economy/3-new-mining-blocks-3-projects-to-be-offered-for-investment-in-2026
- USGS Mineral Commodity Summaries 2026: https://pubs.usgs.gov/periodicals/mcs2026/mcs2026-cobalt.pdf
