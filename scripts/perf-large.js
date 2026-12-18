// In-page measurement of the large demo account. See docs/PERFORMANCE.md.
// Open the app with ?demo&large=1 at 1440 by 900 and wait 5 seconds. Paste this file into the DevTools console.
// window.__first then holds the first render numbers of the page load.
// window.__perf holds the interaction numbers once its running field is gone. That takes about 40 seconds.
(async () => {
  window.__first = await (async () => {
  const get = (type) => new Promise((res) => { const out = []; try { const o = new PerformanceObserver((l) => out.push(...l.getEntries())); o.observe({ type, buffered: true }); setTimeout(() => { o.disconnect(); res(out); }, 200); } catch { res(out); } });
  const [lcp, paint, loaf] = await Promise.all([get('largest-contentful-paint'), get('paint'), get('long-animation-frame')]);
  const early = loaf.filter((e) => e.startTime < 6000);
  const nav = performance.getEntriesByType('navigation')[0];
  return {
    fcp: Math.round(paint.find((p) => p.name === 'first-contentful-paint')?.startTime ?? -1),
    lcp: Math.round(lcp.at(-1)?.startTime ?? -1),
    domContentLoaded: Math.round(nav.domContentLoadedEventEnd),
    loafCount: early.length,
    loafTotal: Math.round(early.reduce((n, e) => n + e.duration, 0)),
    loafMax: Math.round(Math.max(0, ...early.map((e) => e.duration))),
    blocking: Math.round(early.reduce((n, e) => n + (e.blockingDuration ?? 0), 0)),
    lastBusyEnd: Math.round(Math.max(0, ...early.map((e) => e.startTime + e.duration))),
    rows: document.querySelectorAll('[data-room-id]').length,
    nodes: document.getElementsByTagName('*').length,
    heapMB: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576),
  };
})();
  (() => { window.__perf = { running: true }; (async () => {
  const raf = () => new Promise((r) => requestAnimationFrame(() => r()));
  const frame = async () => { await raf(); await new Promise((r) => setTimeout(r, 0)); };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, max = 8000) => { const t = performance.now(); while (!fn()) { if (performance.now() - t > max) return false; await raf(); } return true; };
  let loafs = [];
  const obs = new PerformanceObserver((l) => loafs.push(...l.getEntries()));
  obs.observe({ type: 'long-animation-frame' });
  const busy = () => { loafs.push(...obs.takeRecords()); const t = loafs.reduce((n, e) => n + e.duration, 0); const m = Math.max(0, ...loafs.map((e) => e.duration)); loafs = []; return { loafTotal: Math.round(t), loafMax: Math.round(m) }; };
  const stats = (a) => { const s = [...a].sort((x, y) => x - y); const avg = a.reduce((n, x) => n + x, 0) / a.length; return { avg: +avg.toFixed(1), p95: +s[Math.floor(s.length * 0.95)].toFixed(1), max: +s[s.length - 1].toFixed(1) }; };
  const out = {};
  const list = document.querySelector('aside.side nav.list');
  // 1. Room list scroll. 150 frames at 120 px per frame, then back to the top.
  await wait(500); await frame(); busy();
  list.scrollTop = 0; await frame();
  const deltas = []; let last = performance.now();
  for (let i = 0; i < 150; i++) { list.scrollTop += 120; await raf(); const now = performance.now(); deltas.push(now - last); last = now; }
  out.scroll = { ...stats(deltas), slowFrames: deltas.filter((d) => d > 20).length, reachedPx: Math.round(list.scrollTop), ...(await (async () => { await frame(); return busy(); })()) };
  // A jump to the end and back.
  let t0 = performance.now(); list.scrollTop = list.scrollHeight; await frame(); list.scrollTop = 0; await frame();
  out.scrollJump = { ms: Math.round(performance.now() - t0), ...(await (async () => { await frame(); return busy(); })()) };
  await wait(300);
  // 2. Switch spaces. Click 8 small rooms, then the large one.
  const rowsBtn = () => [...document.querySelectorAll('[data-room-id] .room')];
  const times = []; const clickOnly = [];
  const targets = rowsBtn().slice(3, 11).map((b) => b.closest('[data-room-id]').dataset.roomId);
  await frame(); busy();
  for (const id of targets) {
    const btn = document.querySelector('[data-room-id="' + id + '"] .room');
    const t = performance.now();
    btn.click();
    await frame(); clickOnly.push(performance.now() - t);
    await until(() => document.querySelector('article.msg[data-mid^="m-' + id + '-"]'));
    await frame();
    times.push(performance.now() - t);
    await wait(250);
  }
  out.switch = { toFirstFrame: stats(clickOnly), toMessages: stats(times), ...(await (async () => { await frame(); return busy(); })()) };
  // Open the large space.
  await wait(300); await frame(); busy();
  document.querySelector('button[aria-label="Filter rooms by name"]').click(); await frame(); const fi = document.querySelector('input[aria-label="Filter rooms"]'); fi.value = 'Large history'; fi.dispatchEvent(new InputEvent('input', { bubbles: true })); await until(() => document.querySelector('[data-room-id="r-large-history"] .room')); await wait(300); await frame(); busy(); const big = document.querySelector('[data-room-id="r-large-history"] .room');
  t0 = performance.now(); big.click();
  await until(() => document.querySelector('article.msg[data-mid^="m-r-large-history-"]')); await frame();
  out.openLarge = { ms: Math.round(performance.now() - t0), ...(await (async () => { await frame(); return busy(); })()) };
  await wait(1500);
  // 3. Load 40 older pages in the large space, about 1200 messages.
  const ml = document.querySelector('div.list[role="log"]');
  await frame(); busy(); t0 = performance.now();
  for (let i = 0; i < 40 && performance.now() - t0 < 60000; i++) {
    const n = document.querySelectorAll('article.msg').length;
    ml.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); ml.scrollTop = 0;
    const ok = await until(() => document.querySelectorAll('article.msg').length > n, 5000);
    if (!ok) break;
    await frame();
  }
  out.loadOlder40 = { ms: Math.round(performance.now() - t0), articles: document.querySelectorAll('article.msg').length, ...(await (async () => { await frame(); return busy(); })()) };
  // Scroll the long message list.
  const md = []; ml.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); ml.scrollTop = 0; await frame(); last = performance.now();
  for (let i = 0; i < 120; i++) { ml.dispatchEvent(new WheelEvent('wheel', { bubbles: true })); ml.scrollTop += 150; await raf(); const now = performance.now(); md.push(now - last); last = now; }
  out.messageScroll = { ...stats(md), slowFrames: md.filter((d) => d > 20).length, ...(await (async () => { await frame(); return busy(); })()) };
  ml.scrollTop = ml.scrollHeight; await wait(800);
  // 4. Type 40 characters in the composer of the large space.
  const ta = document.querySelector('textarea[aria-label]') ;
  const comp = [...document.querySelectorAll('textarea')].find((x) => x.closest('form, .composer, footer')) ?? ta;
  comp.focus(); await frame(); busy();
  const keys = [];
  for (const ch of 'The quick brown fox jumps over the lazy d') {
    const t = performance.now();
    comp.value += ch; comp.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
    await frame(); keys.push(performance.now() - t);
  }
  out.typing = { perKey: stats(keys), ...(await (async () => { await frame(); return busy(); })()) };
  comp.value = ''; comp.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentBackward' }));
  await wait(500);
  // 5. Search. Open the panel, type a word, wait for results.
  await frame(); busy();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'F', code: 'KeyF', metaKey: true, shiftKey: true, bubbles: true }));
  await until(() => document.querySelector('input[aria-label="Search query"]'));
  const si = document.querySelector('input[aria-label="Search query"]');
  const sk = [];
  t0 = performance.now();
  for (const ch of 'latency') { const t = performance.now(); si.value += ch; si.dispatchEvent(new InputEvent('input', { bubbles: true })); await frame(); sk.push(performance.now() - t); }
  const tq = performance.now();
  await until(() => document.querySelectorAll('[role="listbox"] [role="option"]').length > 0, 10000); await frame();
  out.search = { perKey: stats(sk), resultsAfterLastKey: Math.round(performance.now() - tq), options: document.querySelectorAll('[role="listbox"] [role="option"]').length, ...(await (async () => { await frame(); return busy(); })()) };
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  obs.disconnect();
  out.nodes = document.getElementsByTagName('*').length;
  return out;
})().then((r) => { window.__perf = r; }, (e) => { window.__perf = { error: String(e) }; }); return 'started'; })();
})();
