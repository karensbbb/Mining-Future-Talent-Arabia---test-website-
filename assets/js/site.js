/* ==========================================================================
   MINING @ Future Talent Arabia: site behaviour
   No dependencies. Every block guards its own elements, so the same file is
   safe to load on pages that only use some of them.
   ========================================================================== */
(function () {
  'use strict';

  var motionOK = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ----------------------------------------------------------------------
     Header state: transparent over the hero, landed on the page ground
     once the hero has scrolled past.
     ---------------------------------------------------------------------- */
  (function header() {
    var hdr = document.getElementById('hdr');
    if (!hdr) return;

    var threshold = 80;
    var queued = false;

    function apply() {
      queued = false;
      var y = window.scrollY || window.pageYOffset || 0;
      hdr.classList.toggle('is-stuck', y > threshold);
    }

    window.addEventListener('scroll', function () {
      if (queued) return;
      queued = true;
      window.requestAnimationFrame(apply);
    }, { passive: true });

    apply();
  })();

  /* ----------------------------------------------------------------------
     Mobile navigation drawer.
     The drawer is a sibling of the header rather than a child so it can
     cover the viewport without inheriting the header's stacking context.
     ---------------------------------------------------------------------- */
  (function drawer() {
    var burger = document.getElementById('burger');
    var panel = document.getElementById('drawer');
    if (!burger || !panel) return;

    function setOpen(open) {
      burger.setAttribute('aria-expanded', String(open));
      panel.classList.toggle('is-open', open);
      panel.setAttribute('aria-hidden', String(!open));
      document.body.classList.toggle('nav-open', open);
      burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    }

    burger.addEventListener('click', function () {
      setOpen(burger.getAttribute('aria-expanded') !== 'true');
    });

    /* Any link closes it: in-page anchors would otherwise scroll behind
       an open panel. */
    panel.addEventListener('click', function (e) {
      if (e.target.closest('a')) setOpen(false);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && burger.getAttribute('aria-expanded') === 'true') {
        setOpen(false);
        burger.focus();
      }
    });

    /* Resizing up to desktop leaves a hidden panel holding the body scroll
       lock, so release it when the drawer's own media query stops applying. */
    var wide = window.matchMedia('(min-width: 72.0625rem)');
    var onChange = function (e) { if (e.matches) setOpen(false); };
    if (wide.addEventListener) wide.addEventListener('change', onChange);
    else wide.addListener(onChange);

    setOpen(false);
  })();

  /* ----------------------------------------------------------------------
     Current page / section marker in the desktop nav.
     ---------------------------------------------------------------------- */
  (function currentLink() {
    var links = document.querySelectorAll('.hdr__nav a');
    if (!links.length) return;

    var here = location.pathname.replace(/\/index\.html$/, '/').replace(/\/$/, '') || '/';

    Array.prototype.forEach.call(links, function (a) {
      var href = a.getAttribute('href') || '';
      if (href.charAt(0) === '#') return;
      var path = a.pathname.replace(/\/index\.html$/, '/').replace(/\/$/, '') || '/';
      if (path === here) a.classList.add('is-current');
    });
  })();

  /* ----------------------------------------------------------------------
     Scroll reveal. Elements start hidden only under the motion-safe media
     query in CSS, so if IntersectionObserver is missing or motion is
     reduced, content is simply visible.
     ---------------------------------------------------------------------- */
  (function reveal() {
    var items = document.querySelectorAll('.reveal');
    if (!items.length) return;

    if (!motionOK || !('IntersectionObserver' in window)) {
      Array.prototype.forEach.call(items, function (el) { el.classList.add('is-in'); });
      return;
    }

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });

    Array.prototype.forEach.call(items, function (el, i) {
      /* Stagger within a row without needing per-element markup. */
      el.style.transitionDelay = (i % 4) * 70 + 'ms';
      io.observe(el);
    });
  })();

  /* ----------------------------------------------------------------------
     Count-up figures. Opt in with data-count="1200" on the element; the
     element's existing text is kept as the final rendering, so the suffix
     and formatting in the HTML stay authoritative.
     ---------------------------------------------------------------------- */
  (function counters() {
    var figs = document.querySelectorAll('[data-count]');
    if (!figs.length) return;

    if (!motionOK || !('IntersectionObserver' in window)) return;

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        run(entry.target);
        io.unobserve(entry.target);
      });
    }, { threshold: 0.5 });

    function run(el) {
      var target = parseFloat(el.getAttribute('data-count'));
      if (isNaN(target)) return;

      var finalText = el.textContent;
      var prefix = el.getAttribute('data-prefix') || '';
      var suffix = el.getAttribute('data-suffix') || '';
      var started = null;
      var dur = 1100;

      function frame(now) {
        if (started === null) started = now;
        var p = Math.min((now - started) / dur, 1);
        var eased = 1 - Math.pow(1 - p, 3);
        var value = Math.round(target * eased);
        el.textContent = prefix + value.toLocaleString('en-US') + suffix;
        if (p < 1) requestAnimationFrame(frame);
        else el.textContent = finalText;
      }

      requestAnimationFrame(frame);
    }

    Array.prototype.forEach.call(figs, function (el) { io.observe(el); });
  })();

  /* ----------------------------------------------------------------------
     Enquiry forms.

     Every form on this site delivers to the address in data-mailto: the
     mining desk inbox. Each form posts to the FormSubmit alias in its
     action attribute. FormSubmit shows a captcha (spam protection), emails
     the submission and any CV to the desk, then sends the visitor to
     thank-you.html, which shows the message for that form.

     A form with no action falls back to a prefilled mail draft to the
     data-mailto address.
     ---------------------------------------------------------------------- */
  /* ----------------------------------------------------------------------
     Thank-you page: ?sent=<form id> picks the message for that form. An
     unknown or missing id keeps the general message already in the page.
     ---------------------------------------------------------------------- */
  (function thanks() {
    var box = document.querySelector('[data-thanks]');
    if (!box) return;
    var id = (location.search.match(/[?&]sent=([^&#]*)/) || [])[1];
    var client = {
      title: 'Your brief is <em>with our mining desk.</em>',
      lede: 'Thank you. We treat every brief as confidential. The consultant who covers your market will reply by email within one business day.',
      steps: ['We read your brief and pass it to the consultant who covers your market.',
              'They reply within one business day to agree the scope of the search.',
              'Once the search is agreed, your first longlist follows in 4 business days.'],
      primary: ['/', 'Back to mining home'], secondary: ['/services.html', 'Our services']
    };
    var COPY = {
      'three-form': {
        title: 'Your role is <em>with Beth.</em>',
        lede: 'Thank you. Beth will be in touch within one business day to confirm the role and book your 20 minute call.',
        steps: ['Beth reads your request and contacts you within one business day.',
                'Within five business days she sends three screened, anonymised candidate profiles.',
                'You talk them through together on a 20 minute call. No obligation.'],
        primary: ['/', 'Back to mining home'], secondary: ['/insights.html', 'Read our insights']
      },
      'brief-form': client,
      'contact-form': client,
      'book-form': {
        title: 'Your meeting request is <em>with our mining desk.</em>',
        lede: 'Thank you. We will confirm a time by email within one business day.',
        steps: ['We check your preferred date against the diary of the consultant who covers your market.',
                'You receive an email confirming the time and how we will meet.'],
        primary: ['/', 'Back to mining home'], secondary: ['/services.html', 'Our services']
      },
      'register-form': {
        title: 'Your CV is <em>with our mining desk.</em>',
        lede: 'Thank you for registering. Your CV goes to no employer without your permission for that role.',
        steps: ['A consultant reads your CV and notes the roles and regions that suit you.',
                'When a search matches your experience, we contact you to talk it through first.',
                'Only with your agreement do we put you forward to that employer.'],
        primary: ['/for-candidates.html', 'Back to candidates'], secondary: ['/insights.html', 'Read our insights']
      }
    };
    var c = id && COPY[decodeURIComponent(id)];
    if (!c) return;
    box.querySelector('[data-thanks-title]').innerHTML = c.title;
    box.querySelector('[data-thanks-lede]').textContent = c.lede;
    var ol = box.querySelector('[data-thanks-steps]');
    ol.innerHTML = '';
    c.steps.forEach(function (s) {
      var li = document.createElement('li');
      li.textContent = s;
      ol.appendChild(li);
    });
    [['[data-thanks-primary]', c.primary], ['[data-thanks-secondary]', c.secondary]].forEach(function (p) {
      var a = box.querySelector(p[0]);
      a.href = p[1][0];
      a.textContent = p[1][1];
    });
  })();

  (function enquiry() {
    var forms = document.querySelectorAll('form[data-enquiry]');
    if (!forms.length) return;

    var DESK = 'recruitment@futuretalentarabia.com';
    var openedAt = Date.now();

    /* Web3Forms access key for recruitment@ (safe to be public). Empty:
       the client forms send through FormSubmit with no captcha. Set: they
       show hCaptcha and send through Web3Forms, which checks the captcha
       itself before delivering. hCaptcha must also be switched on for the
       form in the Web3Forms dashboard, or it is not enforced. */
    var W3F_KEY = 'c9c2218e-9dff-4641-8ec1-cac1ae31ab42';
    var W3F_URL = 'https://api.web3forms.com/submit';
    /* Web3Forms' shared hCaptcha site key for its free plan. */
    var HCAPTCHA_SITE = '50b2fe65-b00b-4b9e-ad62-3ba471098be2';
    var captchaWaiting = null;

    /* hCaptcha is fetched once, and only when a visitor nears a form. */
    function withCaptcha(ready) {
      if (window.hcaptcha && window.hcaptcha.render) { ready(); return; }
      if (captchaWaiting) { captchaWaiting.push(ready); return; }
      captchaWaiting = [ready];
      window.ftaCaptchaReady = function () {
        captchaWaiting.forEach(function (fn) { fn(); });
        captchaWaiting = null;
      };
      var s = document.createElement('script');
      s.src = 'https://js.hcaptcha.com/1/api.js?render=explicit&onload=ftaCaptchaReady';
      s.async = true;
      s.onerror = function () { captchaWaiting = null; s.remove(); };
      document.head.appendChild(s);
    }
    var sentId = (location.search.match(/[?&]sent=([^&#]*)/) || [])[1];
    if (sentId) sentId = decodeURIComponent(sentId);

    Array.prototype.forEach.call(forms, function (form) {
      var status = form.querySelector('.form__status');
      var submit = form.querySelector('button[type="submit"]');
      var submitLabel = submit ? submit.textContent : '';
      var to = form.getAttribute('data-mailto') || DESK;
      /* The CV form stays with FormSubmit: it carries a file. */
      var usesCaptcha = !!W3F_KEY && !form.querySelector('input[type="file"]');
      var captchaId = null;
      var startCaptcha = function () {};

      if (usesCaptcha && submit) {
        var captchaBox = document.createElement('div');
        captchaBox.className = 'form__captcha';
        submit.parentNode.insertBefore(captchaBox, submit);
        /* hCaptcha's normal box is 303px wide. Narrow phones get the compact
           one, and turning the screen swaps it unless already ticked. */
        var captchaSize = '';
        var drawCaptcha = function () {
          var size = captchaBox.clientWidth < 303 ? 'compact' : 'normal';
          if (size === captchaSize) return;
          if (captchaId !== null) {
            if (window.hcaptcha.getResponse(captchaId)) return;
            window.hcaptcha.remove(captchaId);
            captchaBox.textContent = '';
          }
          captchaSize = size;
          var rgb = (getComputedStyle(document.body).backgroundColor.match(/\d+/g) || [255]).map(Number);
          captchaId = window.hcaptcha.render(captchaBox, {
            sitekey: HCAPTCHA_SITE,
            theme: rgb[0] < 128 ? 'dark' : 'light',
            size: size
          });
        };
        startCaptcha = function () {
          withCaptcha(function () { if (captchaId === null) drawCaptcha(); });
        };
        window.addEventListener('resize', function () { if (captchaId !== null) drawCaptcha(); });
        form.addEventListener('focusin', startCaptcha);
        if ('IntersectionObserver' in window) {
          var near = new IntersectionObserver(function (entries) {
            if (entries.some(function (en) { return en.isIntersecting; })) { near.disconnect(); startCaptcha(); }
          }, { rootMargin: '400px' });
          near.observe(form);
        } else startCaptcha();
      }

      function say(msg, kind) {
        if (!status) return;
        status.textContent = msg;
        status.className = 'form__status form__status--' + kind;
        status.hidden = false;
      }

      /* Field names starting with "_" are instructions to the relay, not
         answers from the visitor: keep them out of the readable draft. */
      function asText(data) {
        var lines = [];
        data.forEach(function (value, key) {
          if (key.charAt(0) === '_' || !String(value).trim()) return;
          lines.push(key.replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); }) + ': ' + value);
        });
        return lines.join('\n');
      }

      function mailFallback(data, subject) {
        window.location.href = 'mailto:' + to +
          '?subject=' + encodeURIComponent(subject) +
          '&body=' + encodeURIComponent(asText(data));
      }

      /* A hidden field the relay reads; created if the markup lacks it. */
      function hidden(name, value) {
        var el = form.querySelector('input[type="hidden"][name="' + name + '"]');
        if (!el) {
          el = document.createElement('input');
          el.type = 'hidden';
          el.name = name;
          form.appendChild(el);
        }
        el.value = value;
      }

      var successText = form.getAttribute('data-success') ||
        'Thank you. Your enquiry is with our mining desk. We treat every brief as confidential and respond within one business day.';

      /* Older return addresses (?sent=<id> on the form's own page) still
         show the message in place. */
      if (form.id && sentId === form.id) say(successText, 'ok');

      /* CV files: type and size are checked here so a visitor is not sent
         to the relay only to be refused there. */
      Array.prototype.forEach.call(form.querySelectorAll('input[type="file"]'), function (input) {
        input.addEventListener('change', function () {
          var file = input.files && input.files[0];
          var msg = '';
          if (file) {
            var max = parseFloat(input.getAttribute('data-max-mb') || '5');
            var ok = (input.getAttribute('accept') || '').split(',').some(function (ext) {
              ext = ext.trim().toLowerCase();
              return ext && file.name.toLowerCase().slice(-ext.length) === ext;
            });
            if (!ok) msg = 'Please attach a PDF or Word document.';
            else if (file.size > max * 1024 * 1024) msg = 'That file is over ' + max + ' MB. Please attach a smaller version.';
          }
          input.setCustomValidity(msg);
          if (msg) {
            input.setAttribute('aria-invalid', 'true');
            say(msg, 'err');
          } else if (input.getAttribute('aria-invalid') === 'true') {
            input.setAttribute('aria-invalid', 'false');
          }
        });
      });

      /* Coming back with the browser's back button restores a disabled
         button from the page cache; switch it back on. */
      window.addEventListener('pageshow', function () {
        if (submit) { submit.disabled = false; submit.textContent = submitLabel; }
      });

      form.addEventListener('submit', function (e) {
        e.preventDefault();

        /* Honeypot: a real person never sees this field, so anything in it
           came from a bot. Fail silently: do not teach it what went wrong. */
        var hp = form.querySelector('input[name="_honey"]');
        if (hp && hp.value) return;

        var firstBad = null;
        Array.prototype.forEach.call(form.querySelectorAll('[required]'), function (el) {
          var bad = !el.checkValidity();
          el.setAttribute('aria-invalid', String(bad));
          if (bad && !firstBad) firstBad = el;
        });

        if (firstBad) {
          say('Please complete the highlighted fields so we can route your enquiry to the right consultant.', 'err');
          firstBad.focus();
          return;
        }

        var data = new FormData(form);
        var subject = form.getAttribute('data-subject') || 'Mining enquiry';
        var who = data.get('company') || data.get('first_name');
        if (who) subject += ': ' + who;

        /* No relay configured: hand the visitor a prefilled email instead. */
        if (!form.getAttribute('action')) {
          mailFallback(data, subject);
          say('Opening your email client with the enquiry prefilled and addressed to ' + to + '.', 'ok');
          return;
        }

        /* The thank-you page with ?sent=<id> picks the right message.
           Analytics counts a lead on any address containing "sent=". */
        var thanks = (/^https?:$/.test(location.protocol) ? location.origin : '') +
          '/thank-you.html?sent=' + encodeURIComponent(form.id);

        /* Forms with a CV use FormSubmit's normal post: it carries the file
           and runs FormSubmit's captcha. */
        if (form.querySelector('input[type="file"]')) {
          hidden('_subject', subject);
          if (form.id) hidden('_next', thanks);
          if (submit) { submit.disabled = true; submit.textContent = 'Sending…'; }
          HTMLFormElement.prototype.submit.call(form);
          return;
        }

        /* Client forms use FormSubmit's direct route (/ajax/), the one
           proven to reach the inbox on 9 December 2026: the normal post
           showed FormSubmit's own "Thanks!" page and delivered nothing.
           The direct route has no FormSubmit captcha, so bots are stopped
           here: the hidden honeypot above, and a form sent within a few
           seconds of the page opening is treated as a bot. */
        if (Date.now() - openedAt < 3000) return;

        var token = '';
        if (usesCaptcha) {
          if (captchaId === null) {
            startCaptcha();
            say('The robot check is still loading. Please try again in a moment, or email ' + to + '.', 'err');
            return;
          }
          token = window.hcaptcha.getResponse(captchaId);
          if (!token) {
            say('Please tick the robot check above the button, then send again.', 'err');
            return;
          }
        }

        /* Sent as plain form fields (not JSON) so the browser makes one
           request instead of a permission check followed by the send:
           FormSubmit can take several seconds per request. */
        var payload = new URLSearchParams();
        data.forEach(function (value, key) {
          if (key === '_next' || key === '_honey' || key === '_captcha') return;
          if (key === '_subject') return;
          payload.append(key, String(value));
        });
        payload.append('_subject', subject);

        if (submit) { submit.disabled = true; submit.textContent = 'Sending…'; }
        var done = false;
        function finish() {
          if (done) return;
          done = true;
          window.location.href = thanks;
        }
        function fail() {
          if (done) return;
          done = true;
          if (submit) { submit.disabled = false; submit.textContent = submitLabel; }
          /* A captcha answer works once: ask for a new one. */
          if (usesCaptcha) window.hcaptcha.reset(captchaId);
          say('Sorry, your enquiry could not be sent just now. Please email it to ' + to + ' and we will pick it up straight away.', 'err');
        }

        /* Web3Forms answers promptly and can refuse a captcha, so wait for
           its real answer (up to 30 seconds) and never assume success. */
        if (usesCaptcha) {
          var mail = new FormData();
          data.forEach(function (value, key) {
            if (key.charAt(0) === '_' || key === 'h-captcha-response' || key === 'g-recaptcha-response') return;
            mail.append(key, value);
          });
          mail.append('access_key', W3F_KEY);
          mail.append('subject', subject);
          mail.append('from_name', 'FTA Mining website');
          mail.append('h-captcha-response', token);
          var limit = setTimeout(fail, 30000);
          fetch(W3F_URL, { method: 'POST', headers: { 'Accept': 'application/json' }, body: mail })
            .then(function (res) {
              return res.json().catch(function () { return {}; }).then(function (body) {
                clearTimeout(limit);
                if (res.ok && body.success === true) finish();
                else fail();
              });
            }).catch(function () { clearTimeout(limit); fail(); });
          return;
        }

        /* FormSubmit only answers once it has emailed the desk, which on
           9 December 2026 took up to 80 seconds. keepalive lets the send
           carry on after the visitor moves to the thank-you page, so they
           wait at most 10 seconds. A clear refusal or a network error
           inside that window still shows the error instead. */
        var patience = setTimeout(finish, 10000);
        fetch(form.getAttribute('action').replace('formsubmit.co/', 'formsubmit.co/ajax/'), {
          method: 'POST',
          headers: { 'Accept': 'application/json' },
          body: payload,
          keepalive: true
        }).then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (body) {
            clearTimeout(patience);
            /* FormSubmit answers 200 even when it refuses, so read the body. */
            if (res.ok && String(body.success) === 'true') finish();
            else fail();
          });
        }).catch(function () { clearTimeout(patience); fail(); });
      });

      /* Clear the invalid marker as soon as the visitor starts fixing it. */
      form.addEventListener('input', function (e) {
        if (e.target.getAttribute('aria-invalid') === 'true' && e.target.checkValidity()) {
          e.target.setAttribute('aria-invalid', 'false');
        }
      });
    });
  })();

  /* ----------------------------------------------------------------------
     Meeting booking: no dates in the past, and a phone number is required
     whenever the visitor asks for a phone call.
     ---------------------------------------------------------------------- */
  (function booking() {
    var form = document.querySelector('form[data-booking]');
    if (!form) return;

    var date = form.querySelector('input[name="preferred_date"]');
    if (date) {
      var d = new Date();
      var pad = function (n) { return (n < 10 ? '0' : '') + n; };
      date.min = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
    }

    var format = form.querySelector('select[name="meeting_format"]');
    var phone = form.querySelector('input[name="phone"]');
    if (!format || !phone) return;
    var mark = phone.closest('.field') && phone.closest('.field').querySelector('span');

    function sync() {
      var need = format.value === 'Phone call';
      phone.required = need;
      if (!need) phone.removeAttribute('aria-invalid');
      if (mark) {
        var star = mark.querySelector('i');
        if (need && !star) { star = document.createElement('i'); star.textContent = '*'; mark.appendChild(document.createTextNode(' ')); mark.appendChild(star); }
        if (!need && star) { star.previousSibling && star.previousSibling.nodeType === 3 && star.previousSibling.remove(); star.remove(); }
      }
    }

    format.addEventListener('change', sync);
    form.addEventListener('reset', function () { setTimeout(sync, 0); });
    sync();
  })();

  /* ----------------------------------------------------------------------
     FAQ: one open at a time within a list.
     ---------------------------------------------------------------------- */
  (function faq() {
    var lists = document.querySelectorAll('[data-accordion]');
    Array.prototype.forEach.call(lists, function (list) {
      var items = list.querySelectorAll('details');
      Array.prototype.forEach.call(items, function (item) {
        item.addEventListener('toggle', function () {
          if (!item.open) return;
          Array.prototype.forEach.call(items, function (other) {
            if (other !== item) other.open = false;
          });
        });
      });
    });
  })();

  /* ----------------------------------------------------------------------
     "3 candidates in 5 days" offer (three-candidates.html).
     OFFER_LIVE switches every placement on or off: the home banner
     button, the cards beside the brief forms, the Insights banners and the
     home page pop up. With it off, ?preview=3candidates shows them for
     the rest of that browser session. Switched on 16 December 2026; to
     pause it, set false, bump the site.js version, and noindex the page.
     ---------------------------------------------------------------------- */
  var OFFER_LIVE = true;
  var o3params = new URLSearchParams(location.search);
  var o3on = OFFER_LIVE;
  try {
    if (o3params.get('preview') === '3candidates') sessionStorage.setItem('fta-3c-preview', '1');
    if (sessionStorage.getItem('fta-3c-preview')) o3on = true;
  } catch (e) {
    if (o3params.get('preview') === '3candidates') o3on = true;
  }

  /* Big Shoulders Display: the offer's display face, fetched only when an
     offer graphic is on the page. */
  function o3font() {
    if (document.getElementById('o3-font')) return;
    var font = document.createElement('link');
    font.id = 'o3-font';
    font.rel = 'stylesheet';
    font.href = 'https://fonts.googleapis.com/css2?family=Big+Shoulders+Display:wght@800;900&family=Unbounded:wght@900&display=swap';
    document.head.appendChild(font);
  }

  (function offer3() {
    if (document.getElementById('three-form')) o3font();
    if (!o3on) return;
    var slots = document.querySelectorAll('[data-o3c]');
    Array.prototype.forEach.call(slots, function (el) { el.hidden = false; });
    if (slots.length) o3font();
  })();

  /* ----------------------------------------------------------------------
     Pop up for the same offer on the home (landing) page.
     Shows once per visit (sessionStorage), shortly after the home page
     opens, whenever the offer is on (OFFER_LIVE, or the preview link).
     ?exclusive=preview forces it on any page, for checking the design.
     ---------------------------------------------------------------------- */
  (function exclusive() {
    var KEY = 'fta-ny27-seen';
    var params = o3params;

    var preview = params.get('exclusive') === 'preview';
    if (!preview) {
      if (!o3on) return;
      var path = location.pathname;
      if (!(path === '/' || /\/index\.html$/.test(path))) return;
      try { if (sessionStorage.getItem(KEY)) return; } catch (e) { /* private mode: show */ }
    }

    function remember() { try { sessionStorage.setItem(KEY, '1'); } catch (e) {} }

    o3font();

    var img = '/assets/img/open-pit-sunset.webp';
    var wrap = document.createElement('div');
    wrap.className = 'xoffer';
    wrap.hidden = true;
    wrap.innerHTML =
      '<div class="xoffer__scrim" data-xclose></div>' +
      '<div class="xoffer__box" role="dialog" aria-modal="true" aria-labelledby="xoffer-title" aria-describedby="xoffer-desc">' +
        '<button class="xoffer__x" type="button" data-xclose aria-label="Close">' +
          '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="1.6"/></svg>' +
        '</button>' +
        '<div class="xoffer__art" style="--x-img:url(' + img + ')">' +
          '<p class="xoffer__stamp"><span>For employers</span><span>Limited places</span></p>' +
          '<p class="xoffer__big" aria-hidden="true"><span>3</span><small>in</small><span>5</span></p>' +
        '</div>' +
        '<div class="xoffer__body">' +
          '<p class="xoffer__kicker">New Year exclusive</p>' +
          '<h2 class="xoffer__title" id="xoffer-title">See who&rsquo;s actually available for <em>your hardest mining role.</em></h2>' +
          '<p class="xoffer__lede" id="xoffer-desc">Get 3 screened candidates, free, in 5 business days. Name one hard to fill role; Beth sends three anonymised profiles, then talks you through them on a 20 minute call.</p>' +
          '<ul class="xoffer__facts">' +
            '<li><b>3</b><span>screened, anonymised profiles</span></li>' +
            '<li><b>5</b><span>business days</span></li>' +
            '<li><b>0</b><span>cost to you</span></li>' +
          '</ul>' +
          '<div class="xoffer__cta">' +
            '<a class="btn btn--ore btn--pill" href="/three-candidates.html" data-xclaim>Get my 3 candidates <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M1 7h11M8 3l4 4-4 4" stroke="currentColor" stroke-width="1.5"/></svg></a>' +
            '<button class="xoffer__later" type="button" data-xclose>Not now</button>' +
          '</div>' +
          '<p class="xoffer__fine">For employers only. One role per company. Profiles are anonymised. Limited places each month.</p>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap);

    var box = wrap.querySelector('.xoffer__box');
    var lastFocus = null;

    function open() {
      lastFocus = document.activeElement;
      wrap.hidden = false;
      document.documentElement.classList.add('xoffer-open');
      requestAnimationFrame(function () { wrap.classList.add('is-in'); });
      wrap.querySelector('[data-xclaim]').focus({ preventScroll: true });
      remember();
      if (typeof window.gtag === 'function') window.gtag('event', 'exclusive_popup_view');
      else if (window.dataLayer) window.dataLayer.push({ event: 'exclusive_popup_view' });
    }
    function close() {
      wrap.classList.remove('is-in');
      document.documentElement.classList.remove('xoffer-open');
      setTimeout(function () { wrap.hidden = true; }, 250);
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }

    Array.prototype.forEach.call(wrap.querySelectorAll('[data-xclose]'), function (el) {
      el.addEventListener('click', close);
    });
    wrap.querySelector('[data-xclaim]').addEventListener('click', function () {
      if (window.dataLayer) window.dataLayer.push({ event: 'exclusive_popup_claim' });
    });
    document.addEventListener('keydown', function (e) {
      if (wrap.hidden) return;
      if (e.key === 'Escape') { close(); return; }
      if (e.key === 'Tab') {
        var f = box.querySelectorAll('a[href], button');
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });

    setTimeout(open, preview ? 600 : 1500);
  })();

  /* ----------------------------------------------------------------------
     Footer year.
     ---------------------------------------------------------------------- */
  (function year() {
    var slots = document.querySelectorAll('[data-year]');
    var y = String(new Date().getFullYear());
    Array.prototype.forEach.call(slots, function (el) { el.textContent = y; });
  })();
})();
