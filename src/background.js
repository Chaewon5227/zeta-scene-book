const openPage = q => chrome.tabs.create({ url: chrome.runtime.getURL('src/book.html' + q) });

chrome.action.onClicked.addListener(() => openPage(''));

// 대화창 안에서 제목을 못 찾았으면 바깥 제타 페이지에 물어봐요.
async function findTitle(scene, sender) {
  if (scene.roomTitle || !sender.frameId) return scene.roomTitle;
  return chrome.tabs.sendMessage(sender.tab.id, { type: 'room-title' }, { frameId: 0 }).catch(() => '');
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type !== 'open-scene') return;
  const id = crypto.randomUUID();
  const roomId = sender.tab?.url?.match(/\/rooms\/([\w-]+)/)?.[1] || ''; // 어느 대화방인지
  findTitle(msg.scene, sender)
    .then(roomTitle => chrome.storage.local.set({ ['draft:' + id]: { id, roomId, createdAt: Date.now(), ...msg.scene, roomTitle } }))
    .then(() => openPage('?draft=' + id))
    .then(() => reply({ ok: true }), e => reply({ ok: false, error: String(e) }));
  return true;
});
