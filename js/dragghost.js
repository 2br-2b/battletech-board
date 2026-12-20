const SEND_INTERVAL_MS = 50;
const REMOTE_EXPIRY_MS = 600;

// Ghost pieces shown while someone drags: our own preview plus everyone else's, which expire on their own.
export function createDragGhosts({ board, send }) {
  const remote = new Map();
  let local = null;
  let lastSentAt = 0;
  const list = () => [...(local ? [local] : []), ...[...remote.values()].map(entry => entry.preview)];
  const refresh = () => board.setEntities({ previews: list() });
  return {
    list,
    refresh,
    setLocal(preview) {
      local = preview;
      refresh();
    },
    showRemote(preview) {
      clearTimeout(remote.get(preview.id)?.timer);
      const timer = setTimeout(() => {
        remote.delete(preview.id);
        refresh();
      }, REMOTE_EXPIRY_MS);
      remote.set(preview.id, { preview, timer });
      refresh();
    },
    sendLive(preview) {
      const now = Date.now();
      if (now - lastSentAt < SEND_INTERVAL_MS) return;
      lastSentAt = now;
      send(preview);
    },
  };
}
