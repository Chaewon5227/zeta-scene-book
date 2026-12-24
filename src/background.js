const openPage = q => chrome.tabs.create({ url: chrome.runtime.getURL('src/book.html' + q) });

chrome.action.onClicked.addListener(() => openPage(''));

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type !== 'open-scene') return;
  const id = crypto.randomUUID();
  const roomId = sender.tab?.url?.match(/\/rooms\/([\w-]+)/)?.[1] || ''; // 어느 대화방인지
  chrome.storage.local.set({ ['draft:' + id]: { id, roomId, createdAt: Date.now(), ...msg.scene } })
    .then(() => openPage('?draft=' + id))
    .then(() => reply({ ok: true }), e => reply({ ok: false, error: String(e) }));
  return true;
});
