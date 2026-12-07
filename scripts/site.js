/* ═══════════════════════════════════════════════════════════════════════════
   SITE — theme, signal color, hero load, essay index, article reader
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var canHover = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var Field = window.Field || { pulse: function () {}, tint: function () {}, attach: function () {} };

  function store(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }

  /* ── Theme ── */
  var themeBtn = document.getElementById('themeToggle');
  function isLight() { return root.getAttribute('data-theme') !== 'dark'; }
  function labelTheme() {
    if (themeBtn) themeBtn.setAttribute('aria-label', isLight() ? 'Switch to dark theme' : 'Switch to light theme');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', isLight() ? '#f2f1ea' : '#030504');
  }
  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      if (isLight()) root.setAttribute('data-theme', 'dark');
      else root.removeAttribute('data-theme');
      store('ao-theme', isLight() ? 'light' : 'dark');
      labelTheme();
    });
  }
  labelTheme();

  /* ── Signal color ── */
  var signalBtns = Array.prototype.slice.call(document.querySelectorAll('.signals button'));
  function currentSignal() { return root.getAttribute('data-signal') || 'phosphor'; }
  function markSignal() {
    var now = currentSignal();
    signalBtns.forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-signal') === now ? 'true' : 'false');
    });
  }
  signalBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      var s = b.getAttribute('data-signal');
      if (s === 'phosphor') root.removeAttribute('data-signal');
      else root.setAttribute('data-signal', s);
      store('ao-signal', s);
      markSignal();
      var r = b.getBoundingClientRect();
      Field.pulse(r.left + r.width / 2, r.top + r.height / 2, 0.5);
    });
  });
  markSignal();

  /* ── Ordered-dither dissolve: an element resolves cell by cell ── */
  var BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  var tiles = [];
  function tile(level) {
    if (tiles[level]) return tiles[level];
    var rects = '';
    for (var i = 0; i < 16; i++) {
      if (BAYER[i] < level) rects += '<rect x="' + (i % 4) + '" y="' + (i >> 2) + '" width="1.03" height="1.03"/>';
    }
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 4 4" shape-rendering="crispEdges">' + rects + '</svg>';
    tiles[level] = 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
    return tiles[level];
  }
  function setMask(el, image, size) {
    el.style.webkitMaskImage = image;
    el.style.maskImage = image;
    el.style.webkitMaskSize = size;
    el.style.maskSize = size;
  }
  function dissolve(el, ms, cellPx) {
    if (!el) return;
    if (el._dissolve) cancelAnimationFrame(el._dissolve);
    if (reduce) { setMask(el, '', ''); return; }
    var size = (cellPx * 4) + 'px ' + (cellPx * 4) + 'px';
    var start = 0, shown = -1;
    function step(now) {
      if (!start) start = now;
      var p = Math.min(1, (now - start) / ms);
      var level = Math.max(1, Math.round(p * 16));
      if (level !== shown) {
        shown = level;
        if (level >= 16) setMask(el, '', '');
        else setMask(el, tile(level), size);
      }
      if (p < 1) el._dissolve = requestAnimationFrame(step);
      else el._dissolve = 0;
    }
    setMask(el, tile(1), size);
    el._dissolve = requestAnimationFrame(step);
  }

  /* ── Hero ── */
  var heroName = document.getElementById('heroName');
  Field.attach(document.querySelector('[data-field-star]'), document.querySelector('[data-field-quiet]'));

  // An essay page keeps the color of its topic.
  var tinted = document.querySelector('[data-tint]');
  if (tinted) Field.tint(tinted.getAttribute('data-tint'));

  function ready() {
    if (root.classList.contains('ready')) return;
    root.classList.add('ready');
    if (heroName) dissolve(heroName, 900, 3);
  }
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(ready);
    setTimeout(ready, 1400);
  } else {
    ready();
  }

  // A click on open field sends a ring through it.
  document.addEventListener('pointerdown', function (e) {
    if (e.button) return;
    if (e.target.closest && e.target.closest('a, button, input, .slab, .sheet, .rail, .bar, .lightbox')) return;
    Field.pulse(e.clientX, e.clientY, 0.55);
  });

  /* ── Essay index: the field takes the color of the essay under the pointer ── */
  var peek = document.getElementById('peek');
  var peekImg = peek ? peek.querySelector('img') : null;
  var essays = Array.prototype.slice.call(document.querySelectorAll('.essay'));
  var peekFor = null;

  function placePeek(e) {
    var w = peek.offsetWidth, h = peek.offsetHeight;
    var x = e.clientX + 28;
    if (x + w > window.innerWidth - 12) x = e.clientX - w - 28;
    var y = Math.min(window.innerHeight - h - 12, Math.max(58, e.clientY - h * 0.5));
    peek.style.transform = 'translate3d(' + Math.round(x) + 'px,' + Math.round(y) + 'px,0)';
  }

  essays.forEach(function (li) {
    var link = li.querySelector('a');
    var signal = li.getAttribute('data-signal');
    var cover = li.getAttribute('data-cover');
    if (!link) return;

    link.addEventListener('pointerenter', function (e) {
      Field.tint(signal);
      if (!peek || !cover || !canHover || window.innerWidth < 900) return;
      if (peekFor !== li) {
        peekFor = li;
        peekImg.src = cover;
        dissolve(peek, 260, 3);
      }
      placePeek(e);
      peek.classList.add('on');
    });
    link.addEventListener('pointermove', function (e) {
      if (peek && peek.classList.contains('on')) placePeek(e);
    });
    link.addEventListener('pointerleave', function () {
      Field.tint(null);
      if (peek) { peek.classList.remove('on'); peekFor = null; }
    });
    link.addEventListener('focus', function () { Field.tint(signal); });
    link.addEventListener('blur', function () { Field.tint(null); });
  });

  if (canHover && essays.length) {
    // Warm the covers so the first hover is instant.
    var warm = function () {
      essays.forEach(function (li) {
        var src = li.getAttribute('data-cover');
        if (src) { var im = new Image(); im.src = src; }
      });
    };
    if (window.requestIdleCallback) requestIdleCallback(warm, { timeout: 3000 });
    else setTimeout(warm, 1500);
  }

  /* ── Bar: mark the section in view ── */
  var navLinks = Array.prototype.slice.call(document.querySelectorAll('.bar-nav a[href^="#"]'));
  if (navLinks.length && window.IntersectionObserver) {
    var byId = {};
    navLinks.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var a = byId[en.target.id];
        if (!a) return;
        if (en.isIntersecting) {
          navLinks.forEach(function (n) { n.removeAttribute('aria-current'); });
          a.setAttribute('aria-current', 'true');
        } else {
          a.removeAttribute('aria-current');
        }
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    Object.keys(byId).forEach(function (id) {
      var el = document.getElementById(id);
      if (el && el.tagName === 'SECTION') io.observe(el);
    });
  }

  /* ── Video: the player loads only after a click ── */
  Array.prototype.slice.call(document.querySelectorAll('.v-frame[data-id]')).forEach(function (a) {
    a.addEventListener('click', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      if (location.protocol === 'file:') return; // the embed needs a web origin; the link still opens YouTube
      e.preventDefault();
      var id = a.getAttribute('data-id');
      var start = parseInt(a.getAttribute('data-start'), 10) || 0;
      var box = document.createElement('div');
      box.className = 'v-frame';
      var f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(id) + '?autoplay=1&rel=0' + (start ? '&start=' + start : '');
      f.title = (a.getAttribute('aria-label') || 'Video').replace(/^Play video: /, '');
      f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      f.allowFullscreen = true;
      f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      box.appendChild(f);
      a.parentNode.replaceChild(box, a);
      f.focus();
    });
  });

  /* ── Copy email ── */
  var copyBtn = document.getElementById('copyEmail');
  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var text = copyBtn.getAttribute('data-copy');
      var done = function () {
        copyBtn.textContent = 'copied';
        setTimeout(function () { copyBtn.textContent = 'copy'; }, 1500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { copyBtn.textContent = 'press ⌘C'; });
      } else {
        copyBtn.textContent = 'press ⌘C';
      }
    });
  }

  /* ── Article reader ── */
  var body = document.querySelector('.article-body');
  if (!body) return;

  var bar = document.getElementById('readProgress');
  var headings = Array.prototype.slice.call(body.querySelectorAll('h2'));
  var tocList = document.getElementById('tocList');
  var toc = [];

  if (tocList) {
    headings.forEach(function (h, i) {
      if (!h.id) {
        h.id = 'sec-' + i + '-' + h.textContent.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36);
      }
      var li = document.createElement('li');
      var a = document.createElement('a');
      a.href = '#' + h.id;
      a.textContent = h.textContent;
      li.appendChild(a);
      tocList.appendChild(li);
      toc.push({ el: h, a: a });
    });
    if (!toc.length) {
      var rail = tocList.closest('.rail');
      if (rail) rail.classList.add('empty');
    }
  }

  var ticking = false;
  function onScroll() {
    ticking = false;
    if (bar) {
      var max = document.documentElement.scrollHeight - window.innerHeight;
      var p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      bar.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    }
    if (toc.length) {
      var active = null;
      for (var i = 0; i < toc.length; i++) {
        if (toc[i].el.getBoundingClientRect().top <= 130) active = toc[i];
      }
      toc.forEach(function (t) {
        if (t === active) t.a.setAttribute('aria-current', 'true');
        else t.a.removeAttribute('aria-current');
      });
    }
  }
  window.addEventListener('scroll', function () {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  window.addEventListener('resize', onScroll);
  onScroll();

  /* Figures open full size */
  var imgs = Array.prototype.slice.call(document.querySelectorAll('.article-cover img, .article-body figure img'));
  if (imgs.length) {
    var lb = document.createElement('div');
    lb.className = 'lightbox';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', 'Figure');
    lb.innerHTML = '<button type="button" class="lb-close">close</button><img alt=""><p class="lb-cap"></p>';
    document.body.appendChild(lb);
    var lbImg = lb.querySelector('img');
    var lbCap = lb.querySelector('.lb-cap');
    var lbClose = lb.querySelector('.lb-close');
    var opener = null;

    var closeLb = function () {
      if (!lb.classList.contains('open')) return;
      lb.classList.remove('open');
      if (opener) opener.focus();
    };
    var openLb = function (img) {
      opener = img;
      lbImg.src = img.currentSrc || img.src;
      lbImg.alt = img.alt;
      var fig = img.closest('figure');
      var cap = fig ? fig.querySelector('figcaption') : null;
      lbCap.textContent = cap ? cap.textContent : '';
      lb.classList.add('open');
      dissolve(lbImg, 320, 4);
      lbClose.focus();
    };

    lb.addEventListener('click', closeLb);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeLb();
    });
    imgs.forEach(function (img) {
      img.setAttribute('tabindex', '0');
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', 'Enlarge figure' + (img.alt ? ': ' + img.alt : ''));
      img.addEventListener('click', function () { openLb(img); });
      img.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLb(img); }
      });
    });
  }
})();
