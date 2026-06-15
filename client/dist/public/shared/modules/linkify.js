import { stripControlChars } from '#@shared/types.js';
const URL_RE = /https?:\/\/[^\s<>"']{1,512}/g;
const MAX_LEN = 2000;
const MAX_LINKS = 8;
export const splitUrlSegments = (s) => {
    var _a;
    if (s.length > MAX_LEN || !s.includes('://'))
        return [{ text: s }];
    const out = [];
    let last = 0;
    let links = 0;
    for (const m of s.matchAll(URL_RE)) {
        if (links >= MAX_LINKS)
            break;
        const url = m[0];
        const i = (_a = m.index) !== null && _a !== void 0 ? _a : 0;
        if (stripControlChars(url) !== url)
            continue;
        if (i > last)
            out.push({ text: s.slice(last, i) });
        out.push({ url });
        last = i + url.length;
        links++;
    }
    if (last < s.length)
        out.push({ text: s.slice(last) });
    return out.length ? out : [{ text: s }];
};
//# sourceMappingURL=linkify.js.map