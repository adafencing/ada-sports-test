// Shared helper: "Arabic = translated text only". Records the bounding boxes of the main layout blocks per page and
// language, then checks that EN and AR boxes are the same (within a few px) while the text differs.
const TOL_X = 3;        // left / width
const TOL_Y = 10;       // top / height (Arabic and Latin fonts have different line metrics)
module.exports = function (ev, ok) {
  const BOX = {};
  const grab = async (page, lang, sels) => {
    await ev('document.fonts.ready.then(function(){return true})');   // web fonts finished loading before measuring
    const data = JSON.parse(await ev("JSON.stringify({boxes:" + JSON.stringify(sels) + ".reduce(function(o,s){var els=document.querySelectorAll(s);var e=els[0];" +
      "o[s]=e?[e.getBoundingClientRect().left,e.getBoundingClientRect().top+window.scrollY,e.getBoundingClientRect().width,e.getBoundingClientRect().height,els.length]:null;return o},{})," +
      "text:document.body.innerText.replace(/\\s+/g,' ').slice(0,4000),dir:document.documentElement.dir,lang:document.documentElement.lang,sw:document.documentElement.scrollWidth})"));
    (BOX[page] = BOX[page] || {})[lang] = data;
  };
  // textWrap: {page: [selectors]} whose HEIGHT (and so the top of anything centred around it) depends only on how many lines a
  // paragraph wraps to; for those, left/width are still compared strictly but top/height are not.
  const compare = (textWrap) => {
    textWrap = textWrap || {};
    Object.keys(BOX).forEach(function (page) {
      const en = BOX[page].en, ar = BOX[page].ar;
      if (!en || !ar) { ok('parity ' + page + ': both languages captured', false); return; }
      ok('parity ' + page + ': <html dir="ltr"> in both languages, lang differs', en.dir === 'ltr' && ar.dir === 'ltr' && en.lang === 'en' && ar.lang === 'ar');
      ok('parity ' + page + ': text content differs EN vs AR', en.text !== ar.text);
      Object.keys(en.boxes).forEach(function (sel) {
        const a = en.boxes[sel], b = ar.boxes[sel];
        if (!a || !b) { ok('parity ' + page + ' ' + sel + ': present in both', !!a && !!b); return; }
        const dl = Math.abs(a[0] - b[0]), dw = Math.abs(a[2] - b[2]), dt = Math.abs(a[1] - b[1]), dh = Math.abs(a[3] - b[3]);
        const loose = (textWrap[page] || []).indexOf(sel) > -1;
        ok('parity ' + page + ' ' + sel + ': same box (left/width <= ' + TOL_X + 'px' + (loose ? ', height = text wrap only' : ', top/height <= ' + TOL_Y + 'px') + ', same count)',
          dl <= TOL_X && dw <= TOL_X && (loose || (dt <= TOL_Y && dh <= TOL_Y)) && a[4] === b[4], 'EN ' + a.slice(0, 4).map(Math.round) + ' AR ' + b.slice(0, 4).map(Math.round));
      });
    });
  };
  // Sub-nav alignment: the first tab's left edge equals the header logo's and the content's left edge (+-2px) at 1440px and 390px; the bar is full width; tabs >= 44px;
  // the active tab is #204F35 with white text; the page does not scroll sideways. send = the test's CDP send().
  const subnavAligned = async (label) => {
    const d = JSON.parse(await ev("(function(){var tabs=Array.from(document.querySelectorAll('.hub-subnav .hub-tab')),tab=tabs[0],logo=document.querySelector('.hub-header-inner .hub-logo'),main=document.querySelector('.hub-main'),act=document.querySelector('.hub-subnav .hub-tab.active'),bar=document.querySelector('.hub-subnav').getBoundingClientRect(),cs=getComputedStyle(act);return JSON.stringify({tab:tab.getBoundingClientRect().left,logo:logo.getBoundingClientRect().left,content:main.getBoundingClientRect().left+parseFloat(getComputedStyle(main).paddingLeft),minH:Math.min.apply(null,tabs.map(function(a){return a.getBoundingClientRect().height})),n:tabs.length,bg:cs.backgroundColor,fg:cs.color,barL:bar.left,barW:bar.width,vw:innerWidth,sw:document.documentElement.scrollWidth})})()"));
    ok(label + ': first tab left ' + d.tab + ' = logo left ' + d.logo + ' = content left ' + d.content + ' (+-2px); bar full width; tabs >= 44px; active tab #204F35 / white; no page scroll',
      Math.abs(d.tab - d.logo) <= 2 && Math.abs(d.tab - d.content) <= 2 && d.barL <= 1 && d.barW >= d.vw - 20 && d.minH >= 43.5 && d.bg === 'rgb(32, 79, 53)' && d.fg === 'rgb(255, 255, 255)' && d.sw <= d.vw + 1 && d.n >= 2, JSON.stringify(d));
  };
  const subnavAt = async (send, label) => {
    const keep = JSON.parse(await ev('JSON.stringify([innerWidth, innerHeight])'));   // put the test's own viewport back afterwards (clearing the override would change it)
    for (const w of [1440, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width: w, height: 900, deviceScaleFactor: 1, mobile: w < 500 });
      await new Promise(r => setTimeout(r, 250));
      await subnavAligned(label + ' @' + w + 'px');
    }
    await send('Emulation.setDeviceMetricsOverride', { width: keep[0], height: keep[1], deviceScaleFactor: 1, mobile: false });
    await new Promise(r => setTimeout(r, 250));
  };
  return { grab, compare, subnavAligned, subnavAt };
};
