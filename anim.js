/* Gerak ala video "Slate": pembuka, tirai melengkung, isi muncul bergantian, tombol jadi dua titik, dan tombol magnet di Pengaturan */
(() => {
  document.addEventListener('touchstart', () => {}, { passive: true }); // agar :active jalan di iOS
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const soft = 'cubic-bezier(.22,1,.36,1)';
  const KIDS = ':scope > :not([hidden])';
  let lag = 0, busy = false, homeY = 0;

  /* ---------- tirai melengkung ---------- */
  const inout = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  const shape = y => `M0 -1H100V${y}Q50 ${y + 26} 0 ${y}Z`;
  const EDGE = y => `M100 ${y}Q50 ${y + 26} 0 ${y}`;
  const sweep = (box, from, to, ms) => new Promise(done => {
    const [fill, edge] = box.querySelectorAll('path'); let t0;
    const step = now => {
      t0 ??= now; const k = Math.min(1, (now - t0) / ms), y = from + (to - from) * inout(k);
      fill.setAttribute('d', shape(y)); edge.setAttribute('d', EDGE(y));
      k < 1 ? requestAnimationFrame(step) : done();
    };
    requestAnimationFrame(step);
  });
  const curtain = () => {
    const d = document.createElement('div'); d.className = 'curtain'; d.setAttribute('aria-hidden', 'true');
    d.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path/><path class="edge"/></svg>';
    document.body.appendChild(d); return d;
  };

  /* ---------- isi muncul bergantian ---------- */
  const rise = (el, d = 0) => el.animate([{ opacity: 0, translate: '0px 18px' }, { opacity: getComputedStyle(el).opacity, translate: '0px 0px' }],
    { duration: 620, delay: lag + d, easing: soft, fill: 'backwards' });
  const SEL = '.top,.tile,.card,.hero,.thead,.item,.lkrow';
  const io = new IntersectionObserver(list => list.filter(e => e.isIntersecting).forEach((e, i) => {
    io.unobserve(e.target); const d = Math.min(i, 8) * 80; rise(e.target, d);
    if (e.target.matches('.card,.hero')) e.target.querySelectorAll(KIDS).forEach((k, n) => { if (!k.matches('.item,.lkrow')) rise(k, d + 120 + Math.min(n, 8) * 65); });
  }));
  const watch = node => { if (calm.matches) return; if (node.matches(SEL)) io.observe(node); node.querySelectorAll(SEL).forEach(el => io.observe(el)); };
  const replay = () => { io.disconnect(); watch(document.body); };

  new MutationObserver(ms => ms.forEach(m => {
    if (m.type === 'childList') return m.addedNodes.forEach(n => n.nodeType === 1 && !n.matches('.curtain') && watch(n));
    if (calm.matches || m.target.hidden || !m.target.matches('.panel.on,.sheet')) return;
    if (m.attributeName === 'class' && m.oldValue.split(' ').includes('on')) return;
    (m.target.querySelector('.box') || m.target).querySelectorAll(KIDS).forEach((k, n) => rise(k, 60 + Math.min(n, 9) * 60));
  })).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'], attributeOldValue: true });

  /* ---------- pembuka ---------- */
  const splash = document.getElementById('splash');
  const start = () => {
    if (!splash || calm.matches) { splash?.remove(); replay(); return; }
    setTimeout(async () => {
      splash.classList.add('bye');           // judul memudar dulu
      await new Promise(r => setTimeout(r, 300));
      splash.style.background = 'none'; lag = 420; replay(); lag = 0;
      await sweep(splash, 100, -30, 850); splash.remove();
    }, 1100);
  };
  document.readyState === 'complete' ? start() : addEventListener('load', start);
  addEventListener('hashchange', () => requestAnimationFrame(replay));

  /* ---------- pindah halaman: tirai turun, ganti isi, tirai naik ---------- */
  document.addEventListener('click', async e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
    const href = a.getAttribute('href'), opening = a.matches('#tiles a.tile');
    const closing = href === '#/' && !document.getElementById('vTool').hidden;
    if (opening) homeY = scrollY;
    if (busy) return e.preventDefault();
    if (calm.matches || !(opening || closing)) return;
    e.preventDefault(); busy = true;
    const c = curtain();
    try {
      await sweep(c, -30, 101, 520);
      lag = 260;
      await new Promise(res => { addEventListener('hashchange', res, { once: true }); setTimeout(res, 400); location.hash = href; });
      scrollTo({ top: opening ? 0 : homeY, behavior: 'instant' });
      await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      lag = 0;
      await sweep(c, 101, -30, 680);
    } finally { c.remove(); busy = false; lag = 0; }
  });

  /* ---------- tombol proses: menyusut jadi dua titik yang menyatu ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest('#btnStart,#nzPvGo,#eqPvGo,#stPvGo');
    if (!b || calm.matches || b.classList.contains('dots')) return;
    b.classList.add('dots'); setTimeout(() => b.classList.remove('dots'), 1100);
  });

  /* ---------- tombol magnet: bagian atas, pilihan alat, Pengaturan & Dukungan ---------- */
  const BASE = '#netBadge,#btnInstall,#btnDonate,#btnSettings,#btnDonate2,#tiles a.tile', INSHEET = 'button,.swatch,.pay';
  const openSheetEl = () => document.querySelector('.sheet:not([hidden])');
  // saat lembar terbuka, hanya isi lembar itu yang magnetik
  const mags = () => { const s = openSheetEl(); return [...(s ? s.querySelectorAll(INSHEET) : document.querySelectorAll(BASE))]; };
  const release = () => document.querySelectorAll(BASE + ',.sheet button,.sheet .swatch,.sheet .pay').forEach(b => { b.style.translate = ''; });
  const pull = (x, y) => {
    if (calm.matches) return;
    mags().forEach(b => {
      const tile = b.matches('.tile,.pay'); // kartu besar
      const r = b.getBoundingClientRect(); if (!r.width) return;
      const [ox, oy = 0] = b.style.translate.split(' ').map(v => parseFloat(v) || 0);
      const cx = r.left + r.width / 2 - ox, cy = r.top + r.height / 2 - oy;
      const dx = x - cx, dy = y - cy, gap = Math.hypot(Math.max(0, Math.abs(dx) - r.width / 2), Math.max(0, Math.abs(dy) - r.height / 2));
      // kartu besar: jangkauan & gerak lebih kecil agar tetangganya tidak ikut tertarik
      const R = tile ? 14 : 48, f = gap < R ? (1 - gap / R) * (tile ? .16 : .4) : 0, max = tile ? 10 : 14, lim = v => Math.max(-max, Math.min(max, v * f));
      b.style.translate = f ? `${lim(dx).toFixed(1)}px ${lim(dy).toFixed(1)}px` : '';
    });
  };
  addEventListener('pointermove', e => { if (e.pointerType !== 'touch') pull(e.clientX, e.clientY); }, { passive: true });
  let y0 = 0, scrolling = false;
  addEventListener('touchstart', e => { y0 = e.touches[0].clientY; scrolling = false; pull(e.touches[0].clientX, y0); }, { passive: true });
  addEventListener('touchmove', e => {
    const t = e.touches[0]; scrolling ||= openSheetEl()?.id !== 'sheetSettings' && Math.abs(t.clientY - y0) > 10; // sedang menggulir: lepaskan magnet
    scrolling ? release() : pull(t.clientX, t.clientY);
  }, { passive: true });
  addEventListener('hashchange', release);
  addEventListener('click', e => { if (e.target.closest('[data-close],#btnDonate,#btnDonate2,#btnSettings')) release(); });
  ['touchend', 'touchcancel'].forEach(n => addEventListener(n, () => setTimeout(release, 90), { passive: true }));
  document.documentElement.addEventListener('mouseleave', release);
})();
