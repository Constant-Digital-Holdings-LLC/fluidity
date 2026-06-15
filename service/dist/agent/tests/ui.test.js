import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
const dom = new JSDOM(`<!DOCTYPE html><html><body>
  <div id="container-main">
    <ul id="site-filter-list"></ul>
    <ul id="collector-filter-list"></ul>
    <span id="visibile-count"></span>
    <span id="filter-count"></span>
    <div id="loader"></div>
    <div id="cell-data">
      <div id="history-data"></div>
      <div id="current-data"></div>
      <div id="end-data"></div>
    </div>
  </div>
</body></html>`);
const g = globalThis;
g['window'] = dom.window;
g['document'] = dom.window.document;
g['HTMLElement'] = dom.window.HTMLElement;
g['HTMLDivElement'] = dom.window.HTMLDivElement;
g['Element'] = dom.window.Element;
g['NodeList'] = dom.window.NodeList;
g['MouseEvent'] = dom.window.MouseEvent;
dom.window.HTMLElement.prototype.scrollIntoView = () => { };
Object.defineProperty(dom.window.HTMLElement.prototype, 'innerText', {
    get() {
        return this.textContent ?? '';
    },
    set(value) {
        this.textContent = value;
    }
});
const { FluidityUI } = await import('#@client/modules/ui.js');
const str = (field, suggestStyle = 0) => ({ suggestStyle, field, fieldType: 'STRING' });
const pkt = (seq, site, plugin, formattedData) => ({
    seq,
    site,
    plugin,
    ts: '2026-06-11T12:00:00.000Z',
    description: `${site} device`,
    formattedData: formattedData ?? [str(`payload-${seq}`)]
});
const byId = (id) => {
    const el = dom.window.document.getElementById(id);
    assert.ok(el, `missing #${id}`);
    return el;
};
const history = [
    pkt(1, 'Verdugo Pk', 'srsSerial'),
    pkt(2, 'Loop Cyn', 'genericSerial'),
    pkt(3, 'Verdugo Pk', 'srsSerial')
];
const ui = new FluidityUI(history);
void test('history packets render with seq ids and packet structure', () => {
    const historyElem = byId('history-data');
    assert.equal(historyElem.childElementCount, 3);
    assert.ok(dom.window.document.getElementById('fp-seq-1'));
    assert.ok(dom.window.document.getElementById('fp-seq-3'));
    const first = byId('fp-seq-1');
    assert.match(first.textContent ?? '', /Verdugo Pk\(/);
    assert.match(first.textContent ?? '', /payload-1/);
});
void test('filter links are rendered once per unique site and collector', () => {
    assert.equal(byId('site-filter-list').querySelectorAll('a.filter-link').length, 2);
    assert.equal(byId('collector-filter-list').querySelectorAll('a.filter-link').length, 2);
    assert.ok(dom.window.document.getElementById('filter-site-Verdugo Pk'));
});
void test('packetAdd renders only packets newer than the history demarcation', () => {
    ui.packetAdd(pkt(2, 'Loop Cyn', 'genericSerial'));
    assert.equal(byId('current-data').childElementCount, 0);
    ui.packetAdd(pkt(4, 'Loop Cyn', 'genericSerial'));
    assert.equal(byId('current-data').childElementCount, 1);
    assert.ok(dom.window.document.getElementById('fp-seq-4'));
});
void test('LINK and DATE fields render as anchor and time elements', () => {
    ui.packetAdd(pkt(5, 'Loop Cyn', 'hamLive', [
        { suggestStyle: 6, field: { name: 'Test Net', location: 'https://ham.live/x' }, fieldType: 'LINK' },
        { suggestStyle: 3, field: '2026-06-11T12:30:00.000Z', fieldType: 'DATE' },
        str('plain', 2)
    ]));
    const el = byId('fp-seq-5');
    const a = el.querySelector('a.fp-link');
    assert.ok(a, 'LINK field should render an anchor');
    assert.equal(a.getAttribute('href'), 'https://ham.live/x');
    assert.equal(a.textContent, 'Test Net');
    assert.ok(el.querySelector('span.fp-date'), 'DATE field should render a date span');
    assert.ok(el.querySelector('span.fp-color-2'), 'STRING style class applied');
});
void test('http(s) URLs inside plain STRING fields render as inline clickable anchors', () => {
    ui.packetAdd(pkt(6001, 'Loop Cyn', 'genericSerial', [str('see https://example.com/path now', 2)]));
    const el = byId('fp-seq-6001');
    const a = el.querySelector('a.fp-link');
    assert.ok(a, 'an http(s) URL in a STRING field becomes an anchor');
    assert.equal(a.getAttribute('href'), 'https://example.com/path');
    assert.equal(a.getAttribute('target'), '_blank');
    assert.equal(a.getAttribute('rel'), 'noopener noreferrer');
    assert.equal(a.textContent, 'https://example.com/path', 'the URL itself is the link text');
    const span = el.querySelector('span.fp-string');
    assert.ok(span, 'the field is still a single fp-line box');
    assert.equal(span.textContent, 'see https://example.com/path now');
    assert.ok(!a.classList.contains('fp-line'), 'inline URL anchor omits the fp-line margin');
    assert.ok(a.classList.contains('fp-color-2'), 'inline anchor inherits the field color');
});
void test('non-http(s) and control-bearing URL-like tokens in STRING fields stay plain text', () => {
    ui.packetAdd(pkt(6101, 'Loop Cyn', 'genericSerial', [
        str('open javascript:alert(1) or ftp://host/f', 0),
        str('http://e\u0007vil.example/x', 0)
    ]));
    const el = byId('fp-seq-6101');
    assert.equal(el.querySelector('a'), null, 'no anchor for javascript:/ftp:/control-bearing tokens');
    assert.match(el.textContent ?? '', /javascript:alert\(1\)/, 'the words still render, just not linked');
    assert.match(el.textContent ?? '', /vil\.example/);
});
void test('splitUrlSegments: ordering and the untrusted-input bounds', async () => {
    const { splitUrlSegments } = await import('#@shared/modules/linkify.js');
    assert.deepEqual(splitUrlSegments('just a log line, no urls'), [{ text: 'just a log line, no urls' }]);
    assert.deepEqual(splitUrlSegments('go https://a.test/x now'), [
        { text: 'go ' },
        { url: 'https://a.test/x' },
        { text: ' now' }
    ]);
    assert.deepEqual(splitUrlSegments('x http://a\u0007b.test y'), [{ text: 'x http://a\u0007b.test y' }]);
    const many = Array.from({ length: 12 }, (_, i) => `https://h.test/${i}`).join(' ');
    const segs = splitUrlSegments(many);
    assert.equal(segs.filter(s => 'url' in s).length, 8, 'caps anchors per field so one absurd line cannot balloon the DOM');
    assert.ok(segs.some(s => 'text' in s && s.text.includes('https://h.test/8')), 'the overflow URLs render as plain text');
    const huge = `https://h.test/${'a'.repeat(2100)}`;
    assert.deepEqual(splitUrlSegments(huge), [{ text: huge }]);
});
const click = (el) => {
    el.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
};
void test('pills are toggles: click filters, click again to clear', async () => {
    const siteLink = byId('filter-site-Verdugo Pk');
    const pill = siteLink.closest('li');
    assert.ok(pill);
    click(siteLink);
    await sleep(20);
    assert.ok(!byId('fp-seq-1').classList.contains('display-none'), 'matching site stays visible');
    assert.ok(byId('fp-seq-2').classList.contains('display-none'), 'other site hidden');
    assert.equal(byId('filter-count').textContent, '1');
    assert.ok(pill.classList.contains('filter-selected'), 'pill shows selected state');
    assert.equal(siteLink.getAttribute('aria-pressed'), 'true');
    click(siteLink);
    await sleep(20);
    assert.ok(!byId('fp-seq-2').classList.contains('display-none'), 'second click restores visibility');
    assert.equal(byId('filter-count').textContent, '0');
    assert.ok(!pill.classList.contains('filter-selected'));
    assert.equal(siteLink.getAttribute('aria-pressed'), 'false');
});
void test('the whole pill is the click target, not just the label', async () => {
    const pill = byId('filter-site-Verdugo Pk').closest('li');
    assert.ok(pill);
    const typeIcon = pill.querySelector('i.fa-tower-cell');
    assert.ok(typeIcon, 'site pill carries its type icon');
    click(typeIcon);
    await sleep(20);
    assert.ok(pill.classList.contains('filter-selected'));
    assert.equal(byId('filter-count').textContent, '1');
    click(pill);
    await sleep(20);
    assert.ok(!pill.classList.contains('filter-selected'));
    assert.equal(byId('filter-count').textContent, '0');
});
void test('site pills carry a liveness dot that decays as the site goes quiet', () => {
    const dot = byId('live-site-Verdugo Pk');
    assert.ok(dot.classList.contains('live-dot'));
    const seen = new Date('2026-06-11T12:00:00.000Z').getTime();
    ui.refreshLiveness(seen + 60_000);
    assert.ok(dot.classList.contains('live-dot--fresh'), 'reported a minute ago: fresh');
    ui.refreshLiveness(seen + 5 * 60_000);
    assert.ok(dot.classList.contains('live-dot--recent'), 'five minutes quiet: recent');
    assert.ok(!dot.classList.contains('live-dot--fresh'));
    ui.refreshLiveness(seen + 30 * 60_000);
    assert.ok(dot.classList.contains('live-dot--stale'), 'half an hour quiet: stale');
});
void test('drawSparkline is harmless where canvas is unavailable (jsdom)', async () => {
    const { drawSparkline } = await import('#@client/modules/pulse.js');
    const canvas = dom.window.document.createElement('canvas');
    assert.doesNotThrow(() => drawSparkline(canvas, [0, 1, 3, 2, 5]));
});
void test('typewriter reveals characters in document order across styled spans', async () => {
    const { typeIn } = await import('#@client/modules/typewriter.js');
    const root = dom.window.document.createElement('div');
    root.innerHTML = '<span>AB</span><span>CD</span><a>EF</a>';
    dom.window.document.body.appendChild(root);
    const frames = [];
    let clock = 1000;
    typeIn(root, { cps: 1000, raf: cb => frames.push(cb), now: () => clock });
    assert.equal(root.textContent, '', 'text blanked before typing starts');
    clock = 1001;
    frames.shift()?.(clock);
    assert.equal(root.textContent, 'AB');
    clock = 1004;
    frames.shift()?.(clock);
    assert.equal(root.textContent, 'ABCDE');
    clock = 1010;
    frames.shift()?.(clock);
    assert.equal(root.textContent, 'ABCDEF');
    assert.equal(frames.length, 0, 'no frame scheduled after completion');
    root.remove();
});
void test('typewriter no-ops to instant text without a frame source', async () => {
    const { typeIn } = await import('#@client/modules/typewriter.js');
    const root = dom.window.document.createElement('div');
    root.innerHTML = '<span>hello</span>';
    typeIn(root);
    assert.equal(root.textContent, 'hello');
});
void test('typewriter no-ops on a mobile-sized viewport, even with a frame source', async () => {
    const { typeIn } = await import('#@client/modules/typewriter.js');
    const g = globalThis;
    const orig = g['matchMedia'];
    g['matchMedia'] = (q) => ({ matches: q.includes('max-width') });
    try {
        const root = dom.window.document.createElement('div');
        root.innerHTML = '<span>hello</span>';
        const frames = [];
        typeIn(root, { cps: 1000, raf: cb => frames.push(cb), now: () => 0 });
        assert.equal(root.textContent, 'hello', 'text left intact (never blanked) on mobile');
        assert.equal(frames.length, 0, 'no animation frame scheduled on mobile');
    }
    finally {
        if (orig === undefined)
            delete g['matchMedia'];
        else
            g['matchMedia'] = orig;
    }
});
void test('renderPulse draws once sized, and does not clear-by-resize on repaint', async () => {
    const { renderPulse } = await import('#@client/modules/pulse.js');
    const calls = [];
    const ctx = new Proxy({}, {
        get: (_t, prop) => {
            if (prop === 'createLinearGradient')
                return () => ({ addColorStop: () => undefined });
            return (...args) => {
                calls.push(prop === 'fillText' ? `fillText:${String(args[0])}` : prop);
            };
        }
    });
    let width = 0;
    let height = 0;
    const canvas = {
        getContext: () => ctx,
        clientWidth: 200,
        clientHeight: 30,
        get width() {
            return width;
        },
        set width(v) {
            width = v;
            calls.push('RESIZE');
        },
        get height() {
            return height;
        },
        set height(v) {
            height = v;
        }
    };
    const pts = [
        { t: 1000, v: 0 },
        { t: 2000, v: 3 },
        { t: 3000, v: 1 }
    ];
    renderPulse(canvas, pts, { now: 3000, windowMs: 2000, label: '5m' });
    renderPulse(canvas, pts, { now: 3500, windowMs: 2000, label: '5m' });
    assert.equal(calls.filter(c => c === 'RESIZE').length, 1, 'resize only when size truly changes');
    assert.ok(calls.includes('stroke') && calls.includes('fill'), 'line and fill drawn');
    assert.ok(calls.includes('fillText:5m'), 'window label drawn');
});
void test('site and collector filters intersect', async () => {
    click(byId('filter-site-Verdugo Pk'));
    click(byId('filter-collector-genericSerial'));
    await sleep(20);
    ['fp-seq-1', 'fp-seq-2', 'fp-seq-3', 'fp-seq-4'].forEach(id => {
        assert.ok(byId(id).classList.contains('display-none'), `${id} should be hidden by intersection`);
    });
    click(byId('filter-site-Verdugo Pk'));
    click(byId('filter-collector-genericSerial'));
    await sleep(20);
    assert.equal(byId('filter-count').textContent, '0');
});
void test('live lines type at a calm rate, go instant under a flood, and stay instant through the cooldown', async () => {
    const { FluidityUI: UI } = await import('#@client/modules/ui.js');
    let clock = 100_000;
    const typed = [];
    const fresh = new UI([pkt(900, 'Verdugo Pk', 'srsSerial')]);
    fresh.now = () => clock;
    fresh.typeFn = (el) => {
        typed.push(el.id);
    };
    let seq = 901;
    for (let i = 0; i < 3; i++) {
        clock += 1200;
        fresh.packetAdd(pkt(seq++, 'Verdugo Pk', 'srsSerial'));
    }
    assert.equal(typed.length, 3, 'calm lines animate');
    const beforeFlood = typed.length;
    for (let i = 0; i < 12; i++) {
        clock += 50;
        fresh.packetAdd(pkt(seq++, 'Verdugo Pk', 'srsSerial'));
    }
    assert.ok(typed.length - beforeFlood <= 1, 'at most the first of the burst animates before the flood trips');
    clock += 1500;
    const beforeDip = typed.length;
    fresh.packetAdd(pkt(seq++, 'Verdugo Pk', 'srsSerial'));
    assert.equal(typed.length, beforeDip, 'the cooldown holds typing off through a momentary dip');
    clock += 4000;
    fresh.packetAdd(pkt(seq++, 'Verdugo Pk', 'srsSerial'));
    assert.equal(typed.length, beforeDip + 1, 'typing resumes once the stream is calm again');
});
void test('floodBypass trips above the rate and stays sticky through the cooldown', async () => {
    const { FluidityUI: UI } = await import('#@client/modules/ui.js');
    const inst = new UI([]);
    let bypassed = false;
    for (let i = 0; i < 2; i++)
        bypassed = inst.floodBypass(1000);
    assert.ok(bypassed, 'a 2nd arrival inside the window trips the flood');
    assert.equal(inst.floodBypass(2100), true, 'the cooldown holds the bypass through a momentary dip');
    assert.equal(inst.floodBypass(5200), false, 'typing resumes once the cooldown lapses');
});
void test('drainRenderQueue: bounded budget per frame, sheds oldest backlog beyond cap', async () => {
    const { drainRenderQueue } = await import('#@client/modules/rxPump.js');
    const q = Array.from({ length: 300 }, (_, i) => i);
    const seen = [];
    const r = drainRenderQueue(q, { budget: 48, cap: 256 }, x => seen.push(x));
    assert.equal(r.dropped, 44, 'oldest 44 shed to honor the cap');
    assert.equal(r.rendered, 48, 'only a frame budget rendered');
    assert.deepEqual(seen, Array.from({ length: 48 }, (_, i) => 44 + i), 'rendered in arrival order after the shed');
    assert.equal(q.length, 300 - 44 - 48, 'remainder stays queued for the next frame');
});
void test('drainRenderQueue: under the cap nothing is dropped; null render only sheds', async () => {
    const { drainRenderQueue } = await import('#@client/modules/rxPump.js');
    const q = [1, 2, 3];
    const seen = [];
    const r = drainRenderQueue(q, { budget: 48, cap: 256 }, x => seen.push(x));
    assert.equal(r.dropped, 0);
    assert.deepEqual(seen, [1, 2, 3]);
    assert.equal(q.length, 0, 'a small queue drains fully within one frame');
    const big = Array.from({ length: 400 }, (_, i) => i);
    const r2 = drainRenderQueue(big, { budget: 48, cap: 256 }, null);
    assert.equal(r2.rendered, 0, 'no render before the UI is ready');
    assert.equal(r2.dropped, 400 - 256, 'but the backlog is still shed to the cap');
    assert.equal(big.length, 256);
});
void test('malformed timestamps render a marker, never the literal "Invalid Date"', () => {
    const fresh = new FluidityUI([pkt(4999, 'Bad Clock', 'srsSerial')]);
    fresh.packetAdd({
        seq: 5000,
        site: 'Bad Clock',
        plugin: 'srsSerial',
        ts: 'not-a-real-timestamp',
        description: 'Bad Clock device',
        formattedData: [str('payload'), { suggestStyle: 3, field: 'also-not-a-date', fieldType: 'DATE' }]
    });
    const el = byId('fp-seq-5000');
    const text = el.textContent ?? '';
    assert.ok(!text.includes('Invalid Date'), 'never shows the literal Invalid Date');
    assert.match(text, /--:--/, 'falls back to a clear marker for the packet ts');
    const dateSpan = el.querySelector('span.fp-date');
    assert.equal(dateSpan?.textContent, '--:--', 'a malformed DATE field also falls back');
});
void test('colorbar: the npm-run-colorbar packet renders every style with its fp-color-N class', async () => {
    const { colorBarPacket, COLORBAR_STYLES } = await import('../bin/colorbar.js');
    assert.equal(COLORBAR_STYLES.length, 11, 'the bar spans styles 0..10');
    const fresh = new FluidityUI([pkt(7000, 'COLORBAR', 'colorbar')]);
    fresh.packetAdd({ ...colorBarPacket(), seq: 7001 });
    const el = byId('fp-seq-7001');
    for (const { style, name } of COLORBAR_STYLES) {
        const span = el.querySelector(`span.fp-color-${style}`);
        assert.ok(span, `style ${style} renders a span.fp-color-${style}`);
        assert.equal(span.textContent, `${style}:${name}`, `style ${style} carries its legend`);
    }
});
void test('resync re-baselines the demarcation so the stream survives a server restart', () => {
    const restartUi = new FluidityUI([pkt(9100, 'Restart Site', 'srsSerial')]);
    restartUi.packetAdd(pkt(9001, 'Restart Site', 'srsSerial'));
    assert.equal(byId('current-data').querySelector('#fp-seq-9001'), null, 'pre-resync: low-seq packet dropped');
    restartUi.resync([pkt(9000, 'Restart Site', 'srsSerial')]);
    restartUi.packetAdd(pkt(9001, 'Restart Site', 'srsSerial'));
    assert.ok(dom.window.document.getElementById('fp-seq-9001'), 'post-resync: the live stream resumes');
});
void test('resync to an empty (freshly restarted) FIFO still renders the next packet', () => {
    const u = new FluidityUI([pkt(9200, 'Fresh Site', 'srsSerial')]);
    u.resync([]);
    u.packetAdd(pkt(1, 'Fresh Site', 'srsSerial'));
    assert.ok(dom.window.document.getElementById('fp-seq-1'), "a brand-new server's first packet renders");
});
void test('vRep heartbeats are presence, not content: site pill + version tooltip, no pane line, no collector pill', () => {
    const d = new JSDOM(`<!DOCTYPE html><html><body>
      <div id="container-main">
        <ul id="site-filter-list"></ul>
        <ul id="collector-filter-list"></ul>
        <span id="visibile-count"></span><span id="filter-count"></span>
        <div id="loader"></div>
        <div id="cell-data"><div id="history-data"></div><div id="current-data"></div><div id="end-data"></div></div>
      </div></body></html>`);
    d.window.HTMLElement.prototype.scrollIntoView = () => { };
    g['window'] = d.window;
    g['document'] = d.window.document;
    g['HTMLElement'] = d.window.HTMLElement;
    g['Element'] = d.window.Element;
    g['NodeList'] = d.window.NodeList;
    g['MouseEvent'] = d.window.MouseEvent;
    const el = (id) => d.window.document.getElementById(id);
    const hb = (seq) => pkt(seq, 'hub-agent', 'vRep', [str('Fluidity Agent 9.9.9', 10)]);
    const u = new FluidityUI([hb(1), pkt(2, 'site-a', 'genericSerial')]);
    assert.equal(el('history-data')?.childElementCount, 1, 'only the data packet renders');
    assert.ok(!el('fp-seq-1'), 'the heartbeat has no pane line');
    assert.ok(el('fp-seq-2'), 'the data packet renders normally');
    const pill = el('filter-site-hub-agent');
    assert.ok(pill, 'a heartbeat-only site still gets its pill');
    assert.ok(el('live-site-hub-agent'), '...with a liveness dot');
    assert.equal(pill.title, 'hub-agent — Fluidity Agent 9.9.9');
    assert.equal(el('filter-site-site-a')?.title, 'site-a — version pending…');
    u.packetAdd(pkt(4, 'site-a', 'vRep', [str('Fluidity Agent 1.0.1', 10)]));
    assert.equal(el('filter-site-site-a')?.title, 'site-a — Fluidity Agent 1.0.1');
    assert.ok(!el('filter-collector-vRep'));
    assert.ok(el('filter-collector-genericSerial'));
    u.packetAdd(hb(3));
    assert.equal(el('current-data')?.childElementCount, 0);
    const seen = new Date('2026-06-11T12:00:00.000Z').getTime();
    u.refreshLiveness(seen + 60_000);
    assert.ok(el('live-site-hub-agent')?.classList.contains('live-dot--fresh'));
});
void test('the Storing stat counts exactly the stored packets - 0 when the FIFO is empty', () => {
    const d = new JSDOM(`<!DOCTYPE html><html><body>
      <div id="container-main">
        <ul id="site-filter-list"></ul>
        <ul id="collector-filter-list"></ul>
        <span id="visibile-count"></span><span id="filter-count"></span>
        <div id="loader"></div>
        <div id="cell-data"><div id="history-data"></div><div id="current-data"></div><div id="end-data"></div></div>
      </div></body></html>`);
    d.window.HTMLElement.prototype.scrollIntoView = () => { };
    Object.defineProperty(d.window.HTMLElement.prototype, 'innerText', {
        get() {
            return this.textContent ?? '';
        },
        set(value) {
            this.textContent = value;
        }
    });
    g['window'] = d.window;
    g['document'] = d.window.document;
    g['HTMLElement'] = d.window.HTMLElement;
    g['Element'] = d.window.Element;
    g['NodeList'] = d.window.NodeList;
    g['MouseEvent'] = d.window.MouseEvent;
    const count = () => d.window.document.getElementById('visibile-count')?.textContent ?? '';
    new FluidityUI([]);
    assert.equal(count(), '0');
    new FluidityUI([
        pkt(1, 'site-a', 'genericSerial'),
        pkt(2, 'site-b', 'srsSerial'),
        pkt(3, 'site-a', 'genericSerial')
    ]);
    assert.equal(count(), '3');
});
void test('pills truncate long labels and share a uniform, adaptive width per group', () => {
    const d = new JSDOM(`<!DOCTYPE html><html><body>
      <div id="container-main">
        <ul id="site-filter-list"></ul>
        <ul id="collector-filter-list"></ul>
        <span id="visibile-count"></span><span id="filter-count"></span>
        <div id="loader"></div>
        <div id="cell-data"><div id="history-data"></div><div id="current-data"></div><div id="end-data"></div></div>
      </div></body></html>`);
    d.window.HTMLElement.prototype.scrollIntoView = () => { };
    Object.defineProperty(d.window.HTMLElement.prototype, 'innerText', {
        get() {
            return this.textContent ?? '';
        },
        set(value) {
            this.textContent = value;
        }
    });
    g['window'] = d.window;
    g['document'] = d.window.document;
    g['HTMLElement'] = d.window.HTMLElement;
    g['Element'] = d.window.Element;
    g['NodeList'] = d.window.NodeList;
    g['MouseEvent'] = d.window.MouseEvent;
    const longSite = 'a-very-long-site-name-indeed';
    new FluidityUI([
        pkt(1, longSite, 'genericSerial'),
        pkt(2, 'gate-1', 'srsSerial'),
        pkt(3, 'water-tank', 'genericSerial')
    ]);
    const link = (id) => {
        const el = d.window.document.getElementById(id);
        assert.ok(el, `missing #${id}`);
        return el;
    };
    const longLink = link(`filter-site-${longSite}`);
    assert.equal(longLink.title, `${longSite} — version pending…`);
    assert.equal(longLink.textContent, `${longSite.slice(0, 15)}..`);
    assert.equal((longLink.textContent ?? '').length, 17);
    assert.equal(link('filter-site-gate-1').textContent, 'gate-1');
    assert.equal(d.window.document.getElementById('site-filter-list')?.style.getPropertyValue('--label-ch'), '17ch');
    assert.equal(d.window.document.getElementById('collector-filter-list')?.style.getPropertyValue('--label-ch'), '13ch');
});
