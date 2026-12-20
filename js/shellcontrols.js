// Page chrome that needs nothing from the game state beyond the room code.
export function wireShellControls({ board, getRoomCode, toast }) {
  document.querySelector('#panel-toggle').addEventListener('click', event => {
    const panel = document.querySelector('#side-panel');
    panel.hidden = !panel.hidden;
    event.target.setAttribute('aria-expanded', String(!panel.hidden));
    event.target.textContent = panel.hidden ? 'Show panel' : 'Hide panel';
    document.querySelector('.board-layout').classList.toggle('panel-hidden', panel.hidden);
  });
  document.querySelector('#copy-link').addEventListener('click', async () => {
    const code = getRoomCode();
    if (!code) return;
    const link = `${location.origin}${location.pathname}#${code}`;
    try {
      await navigator.clipboard.writeText(link);
      toast('Join link copied.');
    } catch {
      window.prompt('Copy this join link:', link);
    }
  });
  document.querySelector('#patterns-toggle').addEventListener('change', event => board.togglePatterns(event.target.checked));
  document.querySelector('#start-source').addEventListener('change', event => {
    document.querySelector('#host-map-file-row').hidden = event.target.value !== 'map-file';
    document.querySelector('#host-game-file-row').hidden = event.target.value !== 'game-file';
  });
}
