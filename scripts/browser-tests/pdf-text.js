// Minimal PDF reader for the print tests (Node built-ins only): page count, page size and the text of every page, as written by
// Chrome / Skia (uncompressed object dictionaries, Flate content streams, Type0 fonts with a ToUnicode map). Not a general PDF parser.
const zlib = require('zlib');

function parse(buf) {
  const s = buf.toString('latin1');
  const objs = {};
  const re = /(\d+) 0 obj([\s\S]*?)endobj/g; let m;
  while ((m = re.exec(s))) {
    const body = m[2], si = body.indexOf('stream');
    let dict = body, data = null;
    if (si > -1 && /^\s*<</.test(body)) {
      dict = body.slice(0, si);
      let start = si + 6; if (body[start] === '\r') start++; if (body[start] === '\n') start++;
      const end = body.lastIndexOf('endstream');
      const raw = Buffer.from(body.slice(start, end), 'latin1');
      data = /FlateDecode/.test(dict) ? safeInflate(raw) : raw;
    }
    objs[m[1]] = { dict: dict, data: data };
  }
  return objs;
}
function safeInflate(b) { try { return zlib.inflateSync(b); } catch (e) { try { return zlib.inflateSync(b.slice(0, b.length - 1)); } catch (e2) { return Buffer.alloc(0); } } }
function refs(str) { const out = []; const re = /(\d+) 0 R/g; let m; while ((m = re.exec(str))) out.push(m[1]); return out; }

function cmapOf(obj) {                       // ToUnicode: code -> string
  const map = {}; if (!obj || !obj.data) return map;
  const t = obj.data.toString('latin1');
  const u = h => { let o = ''; for (let i = 0; i + 3 < h.length + 1; i += 4) o += String.fromCharCode(parseInt(h.slice(i, i + 4), 16)); return o; };
  let m, re = /beginbfchar([\s\S]*?)endbfchar/g;
  while ((m = re.exec(t))) { const r = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g; let x; while ((x = r.exec(m[1]))) map[parseInt(x[1], 16) + ':' + x[1].length] = u(x[2]); }
  re = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((m = re.exec(t))) {
    const r = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g; let x;
    while ((x = r.exec(m[1]))) {
      const lo = parseInt(x[1], 16), hi = parseInt(x[2], 16), len = x[1].length;
      if (x[4] !== undefined) { const base = parseInt(x[4], 16), pre = x[4].slice(0, -4); for (let c = lo; c <= hi; c++) map[c + ':' + len] = (pre ? u(pre) : '') + String.fromCharCode(base + (c - lo)); }
      else { const list = (x[5].match(/<([0-9A-Fa-f]+)>/g) || []).map(h => u(h.slice(1, -1))); for (let c = lo; c <= hi; c++) map[c + ':' + len] = list[c - lo] || ''; }
    }
  }
  return map;
}

function read(buf) {
  const objs = parse(buf), pages = [];
  const cmaps = {};
  Object.keys(objs).forEach(k => { const d = objs[k].dict; if (/\/Type\s*\/Font\b/.test(d) && /\/ToUnicode/.test(d)) cmaps[k] = cmapOf(objs[refs(d.slice(d.indexOf('/ToUnicode')))[0]]); });
  const fontMapOf = (resStr) => {            // /F4 12 0 R -> cmap of font object 12
    const out = {}; const fi = resStr.indexOf('/Font'); if (fi < 0) return out;
    let seg = resStr.slice(fi + 5);
    const ref = /^\s*(\d+) 0 R/.exec(seg); if (ref && objs[ref[1]]) seg = objs[ref[1]].dict;
    const re = /\/([A-Za-z0-9_+.-]+)\s+(\d+) 0 R/g; let m; while ((m = re.exec(seg))) out[m[1]] = cmaps[m[2]] || null; return out;
  };
  Object.keys(objs).forEach(k => {
    const d = objs[k].dict;
    if (!/\/Type\s*\/Page\b(?!s)/.test(d)) return;
    const mb = /\/MediaBox\s*\[\s*([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s+([\d.\-]+)\s*\]/.exec(d);
    let res = d.slice(d.indexOf('/Resources') + 10); const rr = /^\s*(\d+) 0 R/.exec(res); if (rr && objs[rr[1]]) res = objs[rr[1]].dict;
    const fonts = fontMapOf(res);
    const ci = d.indexOf('/Contents');
    let contents = [];
    if (ci > -1) {
      const after = d.slice(ci + 9), br = after.trim().charAt(0) === '[';
      contents = refs(br ? after.slice(0, after.indexOf(']') + 1) : after.split('/')[0]);
    }
    let text = '', cur = null, bytes = 0;
    contents.forEach(c => {
      const o = objs[c]; if (!o || !o.data) return; bytes += o.data.length;
      const t = o.data.toString('latin1');
      const re = /\/([A-Za-z0-9_+.-]+)\s+[\d.]+\s+Tf|\[((?:[^\]\\]|\\.)*)\]\s*TJ|<([0-9A-Fa-f]+)>\s*Tj|\(((?:[^)\\]|\\.)*)\)\s*Tj|\bET\b/g; let m;
      const dec = (hex) => { if (!cur) return ''; let o = ''; const w = hexWidth(cur); for (let i = 0; i < hex.length; i += w) o += cur[parseInt(hex.slice(i, i + w), 16) + ':' + w] || ''; return o; };
      while ((m = re.exec(t))) {
        if (m[1] !== undefined) cur = fonts[m[1]] || null;
        else if (m[2] !== undefined) { const hs = m[2].match(/<([0-9A-Fa-f]+)>/g) || []; hs.forEach(h => { text += dec(h.slice(1, -1)); }); }
        else if (m[3] !== undefined) text += dec(m[3]);
        else if (m[4] !== undefined) text += m[4];
        else text += '\n';
      }
    });
    pages.push({ obj: +k, w: mb ? +mb[3] - +mb[1] : null, h: mb ? +mb[4] - +mb[2] : null, text: text, bytes: bytes });
  });
  pages.sort((a, b) => a.obj - b.obj);
  return { pages: pages, count: pages.length };
}
function hexWidth(cmap) { if (!cmap) return 4; if (cmap.__w) return cmap.__w; const k = Object.keys(cmap)[0]; if (!k) return 4; Object.defineProperty(cmap, '__w', { value: +k.split(':')[1], enumerable: false }); return cmap.__w; }
module.exports = { read };
