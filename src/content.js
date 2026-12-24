// 스냅샷 위에 '장면 저장' 버튼을 띄워요. 제타의 화면 요소는 건드리지 않고 별도 층에 그려요.
//
// 대화창은 제타 페이지 안에 끼워진 frame.pingpong.ai 프레임이에요.
// 그 주소가 제타 밖에서 열렸을 때는 아무것도 하지 않아요.
(() => {
  const isZeta = o => /^https:\/\/([\w-]+\.)*zeta-ai\.io$/.test(o);
  const framed = window !== window.top;
  if (!isZeta(location.origin) && !(framed && [...location.ancestorOrigins].some(isZeta))) return;
  const inRoom = () => framed ? innerWidth >= 360 && innerHeight >= 400 : SCENE_CONFIG.roomPath.test(location.pathname);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483000';
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    button{position:fixed;pointer-events:auto;display:none;border:0;border-radius:8px;padding:9px 14px;
      font:600 14px/1.2 system-ui,sans-serif;color:#16211d;background:#f4f7f5;box-shadow:0 2px 10px #0007;cursor:pointer}
    button:hover{background:#fff} button:disabled{cursor:progress;opacity:.85}
    button:focus-visible{outline:3px solid #2f8f6f;outline-offset:2px}
  </style>`;
  document.documentElement.append(host);

  const buttons = new Map();

  // <img>와 배경 이미지로 넣은 그림을 모두 찾아요.
  const bgUrl = el => getComputedStyle(el).backgroundImage.match(/url\("?(.*?)"?\)/)?.[1] || '';
  const imageUrl = el => el.tagName === 'IMG' ? el.currentSrc || el.src : bgUrl(el);

  function isSnapshot(el) {
    const r = el.getBoundingClientRect(), min = SCENE_CONFIG.minSnapshotSize;
    if (r.width < min || r.height < min || el.closest('header,nav')) return false;
    if (r.width >= innerWidth * 0.95) return false; // 스냅샷을 눌러 크게 본 화면
    if (el.tagName === 'IMG') return el.complete && el.naturalWidth >= min;
    return !el.textContent.trim() && !!bgUrl(el);
  }

  const candidates = () => [...document.images, ...document.querySelectorAll('div,span,a,button,figure')].filter(isSnapshot);

  // 크게 보기나 메뉴가 스냅샷을 덮고 있는지 확인해요.
  function isCovered(img, x, y) {
    const top = document.elementFromPoint(x, y);
    const card = img.parentElement?.parentElement || img;
    return !!top && !top.contains(img) && !card.contains(top);
  }

  function place() {
    for (const [img, b] of buttons) {
      if (!img.isConnected || !inRoom() || !isSnapshot(img)) { b.remove(); buttons.delete(img); continue; }
      const r = img.getBoundingClientRect(), s = findScroller(img);
      const box = s === document.scrollingElement ? { top: 0, bottom: innerHeight } : s.getBoundingClientRect();
      const top = Math.max(r.top, box.top) + 12;
      const show = top + 40 < Math.min(r.bottom, box.bottom) && !isCovered(img, r.left + 30, top + 10);
      b.style.display = show ? 'block' : 'none';
      b.style.top = top + 'px';
      b.style.left = r.right - 12 - b.offsetWidth + 'px';
    }
  }

  function scan() {
    if (!host.isConnected) document.documentElement.append(host); // 페이지가 다시 그려지며 지워진 경우
    if (inRoom()) for (const img of candidates()) {
      if (buttons.has(img)) continue;
      const b = document.createElement('button');
      b.textContent = '장면 저장';
      b.addEventListener('click', () => save(img, b));
      root.append(b);
      buttons.set(img, b);
    }
    place();
  }

  async function localImage(src) { // blob: 주소는 이 페이지 안에서만 읽을 수 있어요.
    if (!src.startsWith('blob:')) return src;
    const blob = await (await fetch(src)).blob();
    return new Promise((ok, no) => {
      const f = new FileReader();
      f.onload = () => ok(f.result); f.onerror = no; f.readAsDataURL(blob);
    });
  }

  async function save(img, b) {
    b.disabled = true; b.textContent = '대화 모으는 중';
    let label = '장면 저장';
    try {
      const image = await localImage(imageUrl(img));
      const title = await readRoomTitle(findScroller(img));
      const lines = await collectBefore(img);
      const res = await chrome.runtime.sendMessage({ type: 'open-scene', scene: { image, lines, roomTitle: title } });
      if (!res?.ok) throw new Error(res?.error);
    } catch (e) {
      console.error('[장면책]', e);
      label = '저장 실패, 새로고침 후 다시 시도';
    }
    b.disabled = false; b.textContent = label; place();
  }

  // '버튼이 안 보여요' 점검: 대화 내용 없이 대화방 제목, 주소의 도메인, 크기만 알려요.
  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    // 제목이 대화창 프레임이 아니라 바깥 제타 페이지에 있을 때, background가 물어봐요.
    if (msg.type === 'room-title') { reply(pickTitle(readTopTexts())); return; }
    if (msg.type === 'diagnose') diagnose(msg.nonce);
  });

  async function diagnose(nonce) {
    const [snapshot] = buttons.keys();
    const title = snapshot ? await readRoomTitle(findScroller(snapshot)) : pickTitle(readTopTexts());
    const size = el => { const r = el.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };
    const big = el => el.getBoundingClientRect().width >= 150 && el.getBoundingClientRect().height >= 150;
    const hostOf = u => { try { return new URL(u, location.href).host || u.slice(0, 5); } catch { return '?'; } };
    chrome.runtime.sendMessage({ type: 'report', nonce, text: [
      `[${framed ? '프레임' : '페이지'}] ${location.host || location.protocol} ${innerWidth}x${innerHeight} 대화방:${inRoom()} 버튼:${buttons.size}`,
      ...(inRoom() ? [`  찾은 제목: ${title || '없음'} (위쪽 글 ${readTopTexts().length}개)`] : []),
      ...[...document.images].filter(big).map(i => `  그림 ${size(i)} 원본${i.naturalWidth} ${hostOf(i.currentSrc)}`),
      ...[...document.querySelectorAll('iframe')].filter(big).map(f => `  끼워진 화면 ${size(f)} ${hostOf(f.src)}`)
    ].join('\n') });
  }

  let queued = false;
  const later = fn => () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; fn(); }); } };
  addEventListener('scroll', later(place), { capture: true, passive: true });
  addEventListener('resize', later(place));
  document.addEventListener('load', later(scan), true);
  new MutationObserver(later(scan)).observe(document.body, { childList: true, subtree: true });
  setInterval(scan, 1500);
  scan();
})();
