// 책 조판: 장면 하나를 펼침면(왼쪽 그림, 오른쪽 글)으로 그려요. 글이 길면 다음 펼침면으로 이어져요.
const PAGE = { w: 900, h: 1200, mx: 96, top: 118, bottom: 1080, size: 27 };
const FONT = '"Gowun Batang","Nanum Myeongjo",Batang,serif';
const INK = '#1f2523', FAINT = '#6d7773', PAPER = '#fbfcfa';

export function proseOf(line, showSpeaker) {
  const text = line.text.trim().replace(/'([^']+)'/g, '‘$1’'); // 곧은 따옴표를 책 따옴표로
  if (line.kind !== 'speech') return text;
  const quoted = `“${text.replace(/^["“”]+|["“”]+$/g, '')}”`;
  return showSpeaker && line.speaker ? `${line.speaker}: ${quoted}` : quoted;
}

// 한국어는 어절 단위로 줄을 바꾸고, 한 어절이 너무 길 때만 글자 단위로 끊어요.
export function wrap(measure, text, width, indent) {
  const rows = []; let row = '';
  const room = () => width - (rows.length ? 0 : indent);
  for (const word of text.split(/\s+/)) {
    const next = row ? row + ' ' + word : word;
    if (measure(next) <= room()) { row = next; continue; }
    if (row) { rows.push(row); row = ''; }
    for (const ch of word) {
      if (row && measure(row + ch) > room()) { rows.push(row); row = ''; }
      row += ch;
    }
  }
  if (row) rows.push(row);
  return rows;
}

function paginateAt(ctx, scene, size) {
  ctx.font = `400 ${size}px ${FONT}`;
  const lead = Math.round(size * 1.85);
  const measure = t => ctx.measureText(t).width, width = PAGE.w - PAGE.mx * 2;
  const pages = [[]]; let y = PAGE.top;
  for (const line of scene.lines.filter(l => l.on && l.text.trim())) {
    const rows = wrap(measure, proseOf(line, scene.showSpeaker), width, size);
    rows.forEach((text, i) => {
      if (y > PAGE.bottom - lead) { pages.push([]); y = PAGE.top; }
      const x = i ? 0 : size, gaps = text.split(' ').length - 1;
      // 문단의 마지막 줄이 아니면 띄어쓰기를 조금씩 넓혀 오른쪽 끝을 맞춰요.
      const gap = i < rows.length - 1 && gaps ? (width - x - measure(text)) / gaps : 0;
      pages.at(-1).push({ text, x, y, gap: gap < size * 0.8 ? gap : 0 });
      y += lead;
    });
  }
  return { pages, size };
}

// 몇 줄 때문에 새 쪽이 생기면, 글자를 조금(최대 4px) 줄여 앞쪽에 담아 봐요.
export function paginate(ctx, scene) {
  const base = paginateAt(ctx, scene, PAGE.size);
  for (let size = PAGE.size - 1; base.pages.length > 1 && size >= PAGE.size - 4; size--) {
    const tighter = paginateAt(ctx, scene, size);
    if (tighter.pages.length < base.pages.length) return tighter;
  }
  return base;
}

function drawText(ctx, x0, rows, size) {
  ctx.font = `400 ${size}px ${FONT}`; ctx.fillStyle = INK; ctx.textAlign = 'left';
  rows.forEach(r => { ctx.wordSpacing = r.gap + 'px'; ctx.fillText(r.text, x0 + PAGE.mx + r.x, r.y + size); });
  ctx.wordSpacing = '0px';
}

function drawPicture(ctx, scene, bitmap) {
  let bottom = 900;
  if (bitmap) {
    // 그림은 자르지 않아요. 세로로 긴 그림만 높이에 맞춰 줄여요.
    const k = Math.min(PAGE.w / bitmap.width, 960 / bitmap.height);
    const w = bitmap.width * k, h = bitmap.height * k;
    ctx.drawImage(bitmap, (PAGE.w - w) / 2, 0, w, h);
    bottom = h;
  } else {
    ctx.fillStyle = '#dfe5e1'; ctx.fillRect(0, 0, PAGE.w, 900);
  }
  ctx.fillStyle = INK; ctx.font = `700 42px ${FONT}`;
  const rows = wrap(t => ctx.measureText(t).width, scene.title || '', PAGE.w - PAGE.mx * 2, 0).slice(0, 2);
  rows.forEach((t, i) => ctx.fillText(t, PAGE.mx, bottom + 92 + i * 58));
  ctx.fillStyle = FAINT; ctx.font = `400 22px ${FONT}`;
  ctx.fillText(new Date(scene.createdAt).toLocaleDateString('ko-KR', { dateStyle: 'long' }),
    PAGE.mx, bottom + 92 + (rows.length - 1) * 58 + 48);
}

function sheet() {
  const c = document.createElement('canvas');
  c.width = PAGE.w * 2; c.height = PAGE.h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, c.width, c.height);
  return [c, ctx];
}

function fold(ctx) {
  const g = ctx.createLinearGradient(PAGE.w - 46, 0, PAGE.w + 46, 0);
  g.addColorStop(0, '#0000'); g.addColorStop(.5, '#0003'); g.addColorStop(1, '#0000');
  ctx.fillStyle = g; ctx.fillRect(PAGE.w - 46, 0, 92, PAGE.h);
}

export async function loadFonts() {
  await Promise.all([400, 700].map(w => document.fonts.load(`${w} 27px "Gowun Batang"`, '가A“')));
}

export function renderScene(scene, bitmap) {
  let [c, ctx] = sheet();
  const { pages, size } = paginate(ctx, scene), sheets = [];
  drawPicture(ctx, scene, bitmap);
  drawText(ctx, PAGE.w, pages[0], size);
  fold(ctx); sheets.push(c);
  for (let i = 1; i < pages.length; i += 2) {
    [c, ctx] = sheet();
    drawText(ctx, 0, pages[i], size);
    if (pages[i + 1]) drawText(ctx, PAGE.w, pages[i + 1], size);
    fold(ctx); sheets.push(c);
  }
  return sheets;
}

// ── 책 표지 ── 책 이름에 따라 천 색이 정해져서, 같은 책은 늘 같은 색이에요.
const CLOTH = ['#24443b', '#5b2a35', '#2b3a5c', '#6a4a1f', '#46325a', '#1f4a57'];
const clothOf = name => CLOTH[[...name].reduce((n, ch) => (n * 31 + ch.codePointAt(0)) >>> 0, 7) % CLOTH.length];

export function renderCover(book, bitmap) {
  const c = document.createElement('canvas');
  c.width = PAGE.w; c.height = PAGE.h;
  const ctx = c.getContext('2d'), m = 110, side = PAGE.w - m * 2;
  ctx.fillStyle = clothOf(book.name); ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#0003'; ctx.fillRect(0, 0, 34, c.height); // 책등 쪽 접힘
  if (bitmap) { // 표지 그림은 가운데를 정사각형으로 보여 줘요.
    const s = Math.min(bitmap.width, bitmap.height);
    ctx.drawImage(bitmap, (bitmap.width - s) / 2, (bitmap.height - s) / 2, s, s, m, m, side, side);
  }
  ctx.fillStyle = '#f7f5ee'; ctx.font = `700 54px ${FONT}`;
  const rows = wrap(t => ctx.measureText(t).width, book.name, side, 0).slice(0, 2);
  rows.forEach((t, i) => ctx.fillText(t, m, m + side + 92 + i * 70));
  ctx.globalAlpha = .85; ctx.font = `400 26px ${FONT}`;
  const who = wrap(t => ctx.measureText(t).width, book.people.join(', '), side, 0)[0] || '';
  ctx.fillText(who, m, m + side + 92 + (rows.length - 1) * 70 + 54);
  return c;
}

// 표지도 본문과 같은 펼침면 크기로 만들어요. 왼쪽은 뒤표지예요.
export function coverSheet(book, bitmap) {
  const [c, ctx] = sheet();
  ctx.fillStyle = clothOf(book.name); ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(renderCover(book, bitmap), PAGE.w, 0);
  return c;
}
