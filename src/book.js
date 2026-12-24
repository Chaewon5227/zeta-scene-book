import { renderScene, renderCover, coverSheet, loadFonts } from './layout.js';
const $ = id => document.getElementById(id);
const db = chrome.storage.local;
let scene, bitmap = null;

const say = t => { $('status').textContent = t; };
const toDataURL = blob => new Promise((ok, no) => {
  const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob);
});
const decode = async url => createImageBitmap(await (await fetch(url)).blob());

const NO_BOOK = '이름 없는 책';
const show = id => ['editor', 'shelf', 'book'].forEach(k => { $(k).hidden = k !== id; });

// 대화방 제목을 쓰고, 제목을 못 찾았으면 가장 많이 말한 인물의 이름을 써요.
function autoBook(s) {
  if (s.roomTitle) return s.roomTitle;
  const count = {};
  for (const l of s.lines) if (l.speaker && l.speaker !== '나') count[l.speaker] = (count[l.speaker] || 0) + 1;
  return Object.keys(count).sort((a, b) => count[b] - count[a])[0] || '';
}

// ── 편집 화면 ──
async function openScene(s) {
  scene = s; bitmap = null;
  scene.title ??= '';
  // 담을 책: 이미 정한 책 → 이 대화방에서 직접 바꾼 이름 → 대화방 제목이나 인물 이름
  const room = 'roomBook:' + scene.roomId;
  scene.book ??= (scene.roomId && (await db.get(room))[room]) || autoBook(scene);
  $('inBook').value = scene.book;
  $('bookList').replaceChildren(...(await allBooks()).map(b => new Option(b.name, b.name)));
  // 처음에는 스냅샷 바로 앞 8문장을 골라 두어요.
  scene.lines.forEach((l, i) => { l.on ??= i >= scene.lines.length - 8; });
  show('editor');
  $('title').value = scene.title; $('speaker').checked = !!scene.showSpeaker;
  say(''); drawLines(); draw();
  await loadImage();
}

async function loadImage() {
  try {
    if (!scene.image) throw new Error('no image');
    if (!scene.image.startsWith('data:')) {
      const res = await fetch(scene.image);
      const blob = await res.blob();
      if (!res.ok || !blob.type.startsWith('image/')) throw new Error('HTTP ' + res.status);
      scene.image = await toDataURL(blob); // 링크가 사라져도 남도록 그림 자체를 저장해요.
    }
    bitmap = await decode(scene.image);
    $('imageHelp').hidden = true;
  } catch {
    $('imageMsg').textContent = '스냅샷을 불러오지 못했어요. 제타에서 스냅샷을 눌러 내려받은 뒤 그 파일을 골라 주세요.';
    $('imageHelp').hidden = false;
  }
  draw();
}

function drawLines() {
  $('lines').replaceChildren(...scene.lines.map(l => {
    const li = document.createElement('li');
    const on = Object.assign(document.createElement('input'), { type: 'checkbox', checked: l.on, ariaLabel: '책에 넣기' });
    const kind = document.createElement('select'); kind.ariaLabel = '문장 종류';
    kind.append(new Option('지문', 'narration'), new Option(l.speaker ? `대사 (${l.speaker})` : '대사', 'speech'));
    kind.value = l.kind;
    const text = Object.assign(document.createElement('textarea'), { value: l.text, rows: 1, ariaLabel: '문장' });
    li.className = l.on ? '' : 'off';
    on.onchange = () => { l.on = on.checked; li.className = l.on ? '' : 'off'; draw(); };
    kind.onchange = () => { l.kind = kind.value; draw(); };
    text.oninput = () => { l.text = text.value; draw(); };
    li.append(on, kind, text);
    return li;
  }));
}

function draw() {
  const n = scene.lines.filter(l => l.on).length;
  $('count').textContent = scene.lines.length
    ? `모은 문장 ${scene.lines.length}개 중 ${n}개를 골랐어요. 글은 바로 고칠 수 있어요.`
    : '대화를 읽지 못했어요. 문장을 직접 추가해 주세요.';
  $('preview').replaceChildren(...renderScene(scene, bitmap));
}

$('inBook').oninput = e => { scene.book = e.target.value; };
$('title').oninput = e => { scene.title = e.target.value; draw(); };
$('speaker').onchange = e => { scene.showSpeaker = e.target.checked; draw(); };
$('add').onclick = () => { scene.lines.push({ kind: 'narration', text: '', speaker: '', on: true }); drawLines(); draw(); $('lines').lastChild.querySelector('textarea').focus(); };
$('file').onchange = async e => { if (e.target.files[0]) { scene.image = await toDataURL(e.target.files[0]); loadImage(); } };

const safe = s => (s || '장면').replace(/[\\/:*?"<>|]/g, ' ').trim() || '장면';
$('png').onclick = async () => {
  const sheets = renderScene(scene, bitmap);
  for (const [i, c] of sheets.entries()) {
    const url = URL.createObjectURL(await new Promise(r => c.toBlob(r, 'image/png')));
    Object.assign(document.createElement('a'), { href: url, download: safe(scene.title) + (sheets.length > 1 ? `_${i + 1}` : '') + '.png' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }
  say('이미지로 저장했어요.');
};
$('keep').onclick = async () => {
  try {
    scene.book = scene.book.trim() || NO_BOOK;
    $('inBook').value = scene.book;
    await db.set({ ['scene:' + scene.id]: scene });
    // 직접 바꾼 이름만 기억해요. 자동으로 정한 이름은 다음에 다시 찾아요.
    const room = 'roomBook:' + scene.roomId;
    if (scene.roomId) await (scene.book === autoBook(scene) ? db.remove(room) : db.set({ [room]: scene.book }));
    await db.remove('draft:' + scene.id);
    history.replaceState(null, '', '?scene=' + scene.id);
    say(`‘${scene.book}’에 담았어요.`);
  } catch { say('담지 못했어요. 컴퓨터 저장 공간을 확인해 주세요.'); }
};

// ── 책장 ──
const allScenes = async () => Object.entries(await db.get(null))
  .filter(([k]) => k.startsWith('scene:')).map(([, v]) => v).sort((a, b) => a.createdAt - b.createdAt);
const sheetsOf = async s => renderScene(s, await bitmapOf(s));

const bitmapOf = s => s.image?.startsWith('data:') ? decode(s.image) : null;

// 장면을 책 이름별로 묶어요. 최근에 담은 책이 앞에 와요.
async function allBooks() {
  const books = new Map();
  for (const s of await allScenes()) {
    const name = s.book || NO_BOOK;
    if (!books.has(name)) books.set(name, { name, scenes: [], people: [] });
    const book = books.get(name);
    book.scenes.push(s);
    for (const l of s.lines) if (l.on && l.speaker && l.speaker !== '나' && !book.people.includes(l.speaker)) book.people.push(l.speaker);
  }
  return [...books.values()].sort((a, b) => b.scenes.at(-1).createdAt - a.scenes.at(-1).createdAt);
}

async function openShelf() {
  history.replaceState(null, '', location.pathname);
  show('shelf');
  const books = await allBooks();
  $('empty').hidden = !!books.length;
  $('books').replaceChildren(...await Promise.all(books.map(async b => {
    const li = document.createElement('li'), open = document.createElement('button');
    const cover = Object.assign(new Image(), { src: renderCover(b, await bitmapOf(b.scenes[0])).toDataURL('image/jpeg', .85), alt: '' });
    const name = Object.assign(document.createElement('strong'), { textContent: b.name });
    const count = Object.assign(document.createElement('small'), { textContent: `장면 ${b.scenes.length}개` });
    open.onclick = () => openBook(b.name);
    open.append(cover, name, count); li.append(open); return li;
  })));
}

// ── 책 한 권 ──
let current = null;
async function openBook(name) {
  current = (await allBooks()).find(b => b.name === name);
  if (!current) return openShelf();
  history.replaceState(null, '', '?book=' + encodeURIComponent(name));
  show('book');
  $('bookName').value = name; $('bookStatus').textContent = '';
  $('cards').replaceChildren(...await Promise.all(current.scenes.map(async s => {
    const li = document.createElement('li'), cap = document.createElement('div'), title = document.createElement('strong');
    const pic = Object.assign(new Image(), { src: (await sheetsOf(s))[0].toDataURL('image/jpeg', .8), alt: '' });
    const edit = Object.assign(document.createElement('button'), { textContent: '고치기', onclick: () => openScene(s) });
    const del = Object.assign(document.createElement('button'), { textContent: '삭제' });
    del.onclick = async () => { if (confirm('이 장면을 책에서 삭제할까요? 되돌릴 수 없어요.')) { await db.remove('scene:' + s.id); openBook(name); } };
    title.textContent = s.title || '제목 없는 장면'; cap.className = 'cap';
    cap.append(title, edit, del); li.append(pic, cap); return li;
  })));
}

$('rename').onclick = async () => {
  const to = $('bookName').value.trim(), from = current.name;
  if (!to || to === from) return;
  if ((await allBooks()).some(b => b.name === to) && !confirm(`‘${to}’ 책이 이미 있어요. 두 책을 합칠까요?`)) return;
  const changes = {};
  for (const s of current.scenes) {
    changes['scene:' + s.id] = { ...s, book: to };
    if (s.roomId) changes['roomBook:' + s.roomId] = to;
  }
  await db.set(changes);
  await openBook(to);
  $('bookStatus').textContent = '이름을 바꿨어요.';
};

$('goShelf').onclick = openShelf;
$('pdf').onclick = async () => {
  $('pdf').disabled = true;
  const sheets = [coverSheet(current, await bitmapOf(current.scenes[0]))];
  for (const s of current.scenes) sheets.push(...await sheetsOf(s));
  const pics = sheets.map(c => Object.assign(new Image(), { src: c.toDataURL('image/jpeg', .92) }));
  await Promise.all(pics.map(p => p.decode()));
  $('print').replaceChildren(...pics);
  $('pdf').disabled = false;
  const old = document.title;
  document.title = safe(current.name); // PDF 파일 이름이 돼요.
  print(); // 인쇄 창에서 'PDF로 저장'을 골라요.
  document.title = old;
};

// ── 점검 ──
$('check').onclick = async () => {
  const nonce = crypto.randomUUID(), found = [];
  const show = () => { $('reportText').value = found.join('\n') || '열려 있는 제타 탭에서 응답이 없어요. 제타 탭을 새로고침한 뒤 다시 눌러 주세요.'; $('report').hidden = false; };
  const hear = m => { if (m.type === 'report' && m.nonce === nonce) { found.push(m.text); show(); } };
  chrome.runtime.onMessage.addListener(hear);
  const tabs = await chrome.tabs.query({ url: ['https://zeta-ai.io/*', 'https://*.zeta-ai.io/*'] });
  tabs.forEach(t => chrome.tabs.sendMessage(t.id, { type: 'diagnose', nonce }).catch(() => {}));
  setTimeout(() => { chrome.runtime.onMessage.removeListener(hear); show(); }, 1500);
};

// ── 시작 ──
await loadFonts();
const q = new URLSearchParams(location.search);
const key = q.has('draft') ? 'draft:' + q.get('draft') : q.has('scene') ? 'scene:' + q.get('scene') : null;
const found = key && (await db.get(key))[key];
found ? openScene(found) : q.has('book') ? openBook(q.get('book')) : openShelf();
