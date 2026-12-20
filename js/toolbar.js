// The board toolbar: which tool is active and the two-step "name it, then tap a hex" placement of pieces and markers.
export function createToolbar({ tools, isHost, getPlaceBlocker, toast }) {
  const form = document.querySelector('#place-panel');
  let tool = 'select';
  let placement = null;
  let pendingKind = null;

  const isMeasuring = () => tool === 'measure' || tool === 'los';
  const isTerrain = () => tool === 'terrain' && isHost();

  function refresh() {
    for (const button of document.querySelectorAll('.toolbar [data-tool]')) {
      button.setAttribute('aria-pressed', String(button.dataset.tool === tool));
    }
    document.querySelector('#terrain-panel').hidden = !isTerrain();
    form.hidden = !pendingKind;
  }

  function reset() {
    placement = null;
    pendingKind = null;
    tool = 'select';
    tools.stop();
    refresh();
  }

  function beginPlacement(kind) {
    const blocker = getPlaceBlocker();
    if (blocker) {
      toast(blocker);
      return;
    }
    placement = null;
    pendingKind = kind;
    tool = kind === 'piece' ? 'add-piece' : 'add-marker';
    tools.stop();
    form.reset();
    document.querySelector('#place-title').textContent = kind === 'piece' ? 'New piece' : 'New marker';
    document.querySelector('#place-desc-row').hidden = kind !== 'marker';
    refresh();
    document.querySelector('#place-name').focus();
  }

  form.addEventListener('submit', event => {
    event.preventDefault();
    const name = document.querySelector('#place-name').value.trim().slice(0, 24);
    if (!name) return;
    placement = { kind: pendingKind, name, description: pendingKind === 'marker' ? document.querySelector('#place-desc').value.slice(0, 500) : '' };
    pendingKind = null;
    refresh();
    toast(`Tap a hex to place ${placement.kind === 'piece' ? 'the piece' : 'the marker'}.`);
  });
  document.querySelector('#place-cancel').addEventListener('click', () => document.querySelector('#clear-tool').click());
  for (const button of document.querySelectorAll('.toolbar [data-tool]')) {
    button.addEventListener('click', () => {
      if (button.dataset.tool === 'add-piece') beginPlacement('piece');
      else if (button.dataset.tool === 'add-marker') beginPlacement('marker');
      else {
        placement = null;
        pendingKind = null;
        tool = button.dataset.tool;
        if (isMeasuring()) tools.select(tool); else tools.stop();
        refresh();
      }
    });
  }

  return {
    refresh,
    reset,
    isMeasuring,
    isTerrain,
    isSelecting: () => tool === 'select' && !placement,
    hasPlacement: () => Boolean(placement),
    // Hands over the pending placement and returns to the select tool.
    takePlacement() {
      const taken = placement;
      placement = null;
      tool = 'select';
      refresh();
      return taken;
    },
  };
}
