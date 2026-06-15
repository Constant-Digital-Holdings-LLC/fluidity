//Shared URL splitter. The web client uses it to make http(s) URLs inside plain
//STRING fields clickable; it enforces the same boundary as the agent's
//tokenizer (tokenize.ts) and isFluidityLink - http(s) only, no control bytes -
//so a pattern-matched URL is never handed to an href as a javascript:/data:
//target or carrying an embedded HTML/terminal-breaking byte. Pure, imports only
//a shared helper, so the browser bundle and (later) the agent can both use it.
//
//Untrusted input: serial/log text is attacker-influenced, so the whole field is
//capped before any matching and the pattern is anchored + length-bounded (no
//nested quantifiers), keeping it off the render hot path under a flood.

import { stripControlChars } from '#@shared/types.js';

//same bounded pattern the agent tokenizer uses: http(s) only, no whitespace /
//angle brackets / quotes, at most 512 chars per URL
const URL_RE = /https?:\/\/[^\s<>"']{1,512}/g;
//cap the field before matching, and bound how many anchors one field can spawn,
//so one absurd line can't churn the matcher or balloon the DOM
const MAX_LEN = 2000;
const MAX_LINKS = 8;

export type UrlSegment = { text: string } | { url: string };

//Split text into ordered text/url segments. A token becomes a {url} only if it
//is a clean http(s) URL with no control bytes (the exact condition linkField /
//isFluidityLink apply); anything else stays inside a {text} run. The common
//no-URL field returns a single {text} segment, so a caller can keep its fast
//path behind one `segments.some(s => 'url' in s)` check.
export const splitUrlSegments = (s: string): UrlSegment[] => {
    if (s.length > MAX_LEN || !s.includes('://')) return [{ text: s }];

    const out: UrlSegment[] = [];
    let last = 0;
    let links = 0;
    for (const m of s.matchAll(URL_RE)) {
        if (links >= MAX_LINKS) break;
        const url = m[0];
        const i = m.index ?? 0;
        //a control-bearing match is never an href: leave it inside the text run
        if (stripControlChars(url) !== url) continue;
        if (i > last) out.push({ text: s.slice(last, i) });
        out.push({ url });
        last = i + url.length;
        links++;
    }
    if (last < s.length) out.push({ text: s.slice(last) });
    return out.length ? out : [{ text: s }];
};
