// 대화 수집: 화면에 보이는 글을 읽어 { kind, text, speaker } 목록으로 바꿔요.
// kind: narration(기울임체 지문) | speech(일반체 대사) | name(화자 이름, 내부용)

function findScroller(el) {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && p.scrollHeight > p.clientHeight + 4) return p;
  }
  return document.scrollingElement;
}

function blockOf(node) {
  let el = node.parentElement;
  while (el && getComputedStyle(el).display.startsWith('inline') && el.parentElement) el = el.parentElement;
  return el;
}

// 지금 그려져 있는 글을 위에서 아래 순서로 읽어요. limitY보다 아래는 버려요.
function readVisibleLines(scroller, limitY = Infinity) {
  const walker = document.createTreeWalker(scroller, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(n) {
      if (n.nodeType === 3) return NodeFilter.FILTER_ACCEPT;
      if (n.matches(SCENE_CONFIG.ignore)) return NodeFilter.FILTER_REJECT;
      return n.tagName === 'BR' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }
  });
  const runs = [];
  let cur = null;
  const flush = () => { if (cur && cur.text.trim()) runs.push(cur); cur = null; };

  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === 1) { flush(); continue; }
    if (!n.data.trim()) { if (cur) cur.text += ' '; continue; }
    const style = getComputedStyle(n.parentElement);
    if (style.visibility === 'hidden' || style.opacity === '0') continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (!r.width || !r.height || r.top >= limitY) continue;

    const italic = style.fontStyle !== 'normal';
    const block = blockOf(n);
    const keepsBreaks = /pre|break-spaces/.test(style.whiteSpace);
    const parts = keepsBreaks ? n.data.split(/\n+/) : [n.data.replace(/\s+/g, ' ')];
    parts.forEach((part, i) => {
      if (i > 0) flush();
      if (cur && (cur.block !== block || cur.italic !== italic)) flush();
      if (!cur) cur = { block, italic, text: '', size: parseFloat(style.fontSize), top: r.top + i * 0.01, left: r.left, right: r.right, bottom: r.bottom };
      cur.text += part;
      cur.right = Math.max(cur.right, r.right);
      cur.bottom = Math.max(cur.bottom, r.bottom);
    });
  }
  flush();
  if (!runs.length) return [];

  // 가장 글자 수가 많은 크기를 본문 크기로 봐요. 시각·모델명 같은 작은 글씨를 걸러내는 기준이에요.
  const weight = {};
  runs.forEach(r => { weight[r.size] = (weight[r.size] || 0) + r.text.length; });
  const bodySize = +Object.keys(weight).sort((a, b) => weight[b] - weight[a])[0];

  const [minA, maxA] = SCENE_CONFIG.avatarSize;
  const avatars = [...scroller.querySelectorAll('img')].map(i => i.getBoundingClientRect())
    .filter(r => r.width >= minA && r.width <= maxA && Math.abs(r.width - r.height) < 6);
  const isName = r => !r.italic && r.text.trim().length <= 20 && avatars.some(a => {
    const mid = (r.top + r.bottom) / 2;
    return r.left >= a.right - 4 && r.left - a.right < 40 && mid > a.top - 8 && mid < a.top + a.height * 0.6;
  });

  const colLeft = Math.min(...runs.map(r => r.left), ...avatars.map(a => a.left));
  const box = scroller.getBoundingClientRect();
  const colRight = Math.max(...runs.map(r => r.right), Math.min(box.right, 2 * (box.left + box.width / 2) - colLeft));
  const width = colRight - colLeft;

  return runs.sort((a, b) => a.top - b.top || a.left - b.left).flatMap(r => {
    const text = r.text.replace(/\s+/g, ' ').trim();
    if (isName(r)) return [{ kind: 'name', text }];
    if (r.size < bodySize * 0.9) return [];
    const bubble = r.block.getBoundingClientRect();
    const gapL = bubble.left - colLeft, gapR = colRight - bubble.right;
    const mine = gapL > width * 0.15 && gapL > gapR * 1.5;
    return [{ kind: r.italic ? 'narration' : 'speech', text, mine }];
  });
}

// ── 대화방 제목 ──
// 대화창 위쪽에 있는 글과 그 위치를 모두 읽어요. 웹 컴포넌트 안쪽(shadow root)도 살펴봐요.
function readTopTexts(root = document.body, found = []) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === 1) { if (n.shadowRoot) readTopTexts(n.shadowRoot, found); continue; }
    const text = n.data.trim(), el = n.parentElement;
    if (!text || text.length > 60 || !el || el.closest('script,style,noscript')) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    if (r.width < 10 || r.height < 10 || r.top < 0 || r.bottom > SCENE_CONFIG.titleArea) continue;
    if (getComputedStyle(el).visibility === 'hidden') continue;
    found.push({ text, top: r.top, bottom: r.bottom, left: r.left });
  }
  return found;
}

// 가장 윗줄에서 가장 왼쪽에 있는 글이 제목이에요.
function pickTitle(texts) {
  if (!texts.length) return '';
  const first = texts.reduce((a, b) => (b.top < a.top ? b : a));
  return texts.filter(t => t.top < first.bottom).reduce((a, b) => (b.left < a.left ? b : a)).text;
}

// 대화를 살짝 스크롤해 봐요. 따라 움직이면 대화, 제자리에 남으면 제목 표시줄이에요.
async function readRoomTitle(scroller) {
  const before = readTopTexts(), start = scroller.scrollTop;
  const move = top => scroller.scrollTo({ top, behavior: 'instant' });
  move(start - 60);
  if (Math.abs(scroller.scrollTop - start) < 20) move(start + 60);
  const moved = Math.abs(scroller.scrollTop - start) >= 20;
  await wait(200);
  const after = readTopTexts();
  move(start);
  if (!moved) return ''; // 스크롤할 수 없으면 대화와 구분할 수 없어요.
  return pickTitle(before.filter(b => after.some(a => a.text === b.text && Math.abs(a.top - b.top) < 2)));
}

const lineKey = l => l.kind + '|' + l.text;

// 위쪽 화면(upper)과 이미 모은 줄(lower)의 겹치는 부분을 찾아 이어 붙여요. 못 찾으면 null.
function mergeOverlap(upper, lower) {
  let best = null;
  for (let i = 0; i < upper.length; i++) {
    let n = 0;
    while (i + n < upper.length && n < lower.length && lineKey(upper[i + n]) === lineKey(lower[n])) n++;
    const complete = n > 0 && (i + n === upper.length || n === lower.length);
    if (complete && (!best || n > best.n)) best = { i, n };
  }
  return best ? upper.slice(0, best.i).concat(lower) : null;
}

// 화자 이름을 뒤따르는 대사에 붙여요.
function attachSpeakers(lines) {
  let speaker = '';
  const out = [];
  for (const l of lines) {
    if (l.kind === 'name') { speaker = l.text; continue; }
    out.push({ kind: l.kind, text: l.text, speaker: l.mine ? '나' : (l.kind === 'speech' ? speaker : '') });
  }
  return out;
}

const wait = ms => new Promise(r => setTimeout(r, ms));

async function collectBefore(img) {
  const scroller = findScroller(img);
  let lines = readVisibleLines(scroller, img.getBoundingClientRect().top);
  const fromBottom = scroller.scrollHeight - scroller.scrollTop;
  const max = SCENE_CONFIG.maxLines;
  try {
    let stuck = 0;
    for (let i = 0; i < SCENE_CONFIG.maxScrollSteps && lines.length < max && stuck < 2; i++) {
      const before = scroller.scrollTop;
      scroller.scrollTop = before - scroller.clientHeight * 0.6;
      await wait(SCENE_CONFIG.scrollWaitMs);
      if (Math.abs(scroller.scrollTop - before) < 2) stuck++; else stuck = 0;
      const seen = readVisibleLines(scroller);
      const merged = lines.length ? mergeOverlap(seen, lines) : null;
      if (!merged) break; // 이어지는지 확신할 수 없으면 거기까지만 써요.
      lines = merged;
    }
  } finally {
    scroller.scrollTop = scroller.scrollHeight - fromBottom;
  }
  return attachSpeakers(lines).slice(-max);
}
