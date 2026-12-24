import { renderScene, loadFonts } from './layout.js';
const $ = id => document.getElementById(id);
const db = chrome.storage.local;
let scene, bitmap = null;

const say = t => { $('status').textContent = t; };
const toDataURL = blob => new Promise((ok, no) => {
  const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob);
});
const decode = async url => createImageBitmap(await (await fetch(url)).blob());

// ── 편집 화면 ──
async function openScene(s) {
  scene = s; bitmap = null;
  scene.title ??= '';
  // 처음에는 스냅샷 바로 앞 8문장을 골라 두어요.
  scene.lines.forEach((l, i) => { l.on ??= i >= scene.lines.length - 8; });
  $('shelf').hidden = true; $('editor').hidden = false;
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
    await db.set({ ['scene:' + scene.id]: scene });
    await db.remove('draft:' + scene.id);
    history.replaceState(null, '', '?scene=' + scene.id);
    say('책장에 담았어요.');
  } catch { say('담지 못했어요. 컴퓨터 저장 공간을 확인해 주세요.'); }
};

// ── 책장 ──
const allScenes = async () => Object.entries(await db.get(null))
  .filter(([k]) => k.startsWith('scene:')).map(([, v]) => v).sort((a, b) => a.createdAt - b.createdAt);
const sheetsOf = async s => renderScene(s, s.image?.startsWith('data:') ? await decode(s.image) : null);

async function openShelf() {
  history.replaceState(null, '', location.pathname);
  $('editor').hidden = true; $('shelf').hidden = false;
  const list = await allScenes();
  $('empty').hidden = !!list.length; $('pdf').hidden = !list.length;
  $('cards').replaceChildren(...await Promise.all(list.map(async s => {
    const li = document.createElement('li'), cap = document.createElement('div'), name = document.createElement('strong');
    const pic = Object.assign(new Image(), { src: (await sheetsOf(s))[0].toDataURL('image/jpeg', .8), alt: '' });
    const edit = Object.assign(document.createElement('button'), { textContent: '고치기', onclick: () => openScene(s) });
    const del = Object.assign(document.createElement('button'), { textContent: '삭제' });
    del.onclick = async () => { if (confirm('이 장면을 책장에서 삭제할까요? 되돌릴 수 없어요.')) { await db.remove('scene:' + s.id); openShelf(); } };
    name.textContent = s.title || '제목 없는 장면'; cap.className = 'cap';
    cap.append(name, edit, del); li.append(pic, cap); return li;
  })));
}
$('goShelf').onclick = openShelf;
$('pdf').onclick = async () => {
  $('pdf').disabled = true;
  const pics = [];
  for (const s of await allScenes()) for (const c of await sheetsOf(s)) pics.push(Object.assign(new Image(), { src: c.toDataURL('image/jpeg', .92) }));
  await Promise.all(pics.map(p => p.decode()));
  $('print').replaceChildren(...pics);
  $('pdf').disabled = false;
  print(); // 인쇄 창에서 'PDF로 저장'을 골라요.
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
found ? openScene(found) : openShelf();
