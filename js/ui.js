import { label } from './hex.js';
import { modifierForMode, rotateFacing, seatColor } from './pieces.js';
import { canChange, getTerrain } from './state.js';
import { terrainInfo } from './terrain.js';

export function showToast(message) {
  const toast = document.querySelector('#toast');
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('visible'), 3500);
}

// Clients receive blanked tokens, so a seat counts as taken when it has a player name too.
export function renderSeats(state, stale = false, hostControls = null) {
  const container = document.querySelector('#seats');
  container.replaceChildren();
  for (let seat = 1; seat <= 4; seat += 1) {
    const entry = state?.seats.find(value => value.seat === seat && (value.token || value.playerName));
    const row = document.createElement('div');
    row.className = 'seat-row';
    const color = document.createElement('span');
    color.className = 'seat-color';
    color.style.backgroundColor = seatColor(seat);
    color.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.textContent = entry
      ? `Seat ${seat} · ${entry.playerName || 'Reserved'} · ${stale ? 'offline (reconnecting)' : entry.connected ? 'connected' : 'away'}`
      : `Seat ${seat} · available`;
    row.append(color, text);
    if (hostControls && entry) {
      row.append(makeButton('Release', () => hostControls.onRelease(seat)));
      if (seat !== hostControls.hostSeat) row.append(makeButton('Kick', () => hostControls.onKick(seat)));
    } else if (hostControls && hostControls.hostSeat === null) {
      row.append(makeButton('Take seat', () => hostControls.onClaim(seat)));
    }
    container.append(row);
  }
}

export function renderSeatPicker({ visible, choices, onChoose, onSpectate }) {
  const picker = document.querySelector('#seat-picker');
  picker.replaceChildren();
  picker.hidden = !visible;
  if (!visible) return;
  const prompt = document.createElement('span');
  prompt.textContent = choices.length ? 'Choose an available seat or spectate:' : 'All four seats are taken. You can spectate.';
  picker.append(prompt);
  for (const seat of choices) picker.append(makeButton(`Seat ${seat}`, () => onChoose(seat)));
  picker.append(makeButton('Spectate', onSpectate));
}

function makeButton(text, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.addEventListener('click', onClick);
  return button;
}

function addPopupField(parent, title, control) {
  const field = document.createElement('label');
  field.append(document.createTextNode(title), control);
  parent.append(field);
}

export function closePopup() {
  const popup = document.querySelector('#popup');
  const hadFocus = popup.contains(document.activeElement);
  popup.hidden = true;
  if (hadFocus) document.querySelector('#board').focus();
}

export function openItemPopup({ kind, item, getState, actor, apply, onDeleted, focus = false }) {
  const state = getState();
  const popup = document.querySelector('#popup');
  popup.replaceChildren();
  popup.hidden = false;
  const titleRow = document.createElement('div');
  titleRow.className = 'popup-title-row';
  const title = document.createElement('h2');
  title.id = 'popup-title';
  title.textContent = item.name;
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.addEventListener('click', closePopup);
  titleRow.append(title, close);
  popup.append(titleRow);
  if (focus) {
    title.tabIndex = -1;
    title.focus();
  }

  const seat = state.seats.find(value => value.seat === item.seat);
  const owner = document.createElement('p');
  owner.textContent = `Seat ${item.seat} · ${seat?.playerName || 'Unknown player'} · ${label({ col: item.c, row: item.r })}`;
  popup.append(owner);
  const terrain = getTerrain(state.map, item.c, item.r);
  const terrainLine = document.createElement('p');
  terrainLine.textContent = `${terrainInfo(terrain.t).label} · elevation ${terrain.e}${terrain.t === 'building' ? ` · height ${terrain.bh} · CF ${terrain.cf}/${terrain.cfMax}` : ''}`;
  popup.append(terrainLine);
  if (terrainInfo(terrain.t).note) {
    const note = document.createElement('p');
    note.textContent = terrainInfo(terrain.t).note;
    popup.append(note);
  }

  const editable = canChange(actor, item);
  if (kind === 'piece') {
    if (editable) {
      const name = document.createElement('input');
      name.maxLength = 24;
      name.value = item.name;
      name.addEventListener('change', () => apply({ type: 'pieceUpdate', id: item.id, fields: { name: name.value } }));
      addPopupField(popup, 'Name', name);
      const mode = document.createElement('select');
      for (const value of ['none', 'walk', 'run', 'jump', 'prone']) {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = value[0].toUpperCase() + value.slice(1);
        mode.append(option);
      }
      mode.value = item.mode;
      const attack = document.createElement('input');
      attack.type = 'number';
      attack.step = '1';
      attack.value = String(item.attackMod);
      mode.addEventListener('change', () => {
        attack.value = String(modifierForMode(mode.value));
        apply({ type: 'pieceUpdate', id: item.id, fields: { mode: mode.value } });
      });
      addPopupField(popup, 'Movement mode', mode);
      const tmm = document.createElement('input');
      tmm.type = 'number';
      tmm.min = '-2';
      tmm.max = '9';
      tmm.step = '1';
      tmm.value = String(item.tmm);
      tmm.addEventListener('change', () => apply({ type: 'pieceUpdate', id: item.id, fields: { tmm: Number(tmm.value) } }));
      addPopupField(popup, 'TMM', tmm);
      attack.addEventListener('change', () => apply({ type: 'pieceUpdate', id: item.id, fields: { attackMod: Number(attack.value) } }));
      addPopupField(popup, 'Attack modifier', attack);
      const rotate = document.createElement('div');
      rotate.className = 'popup-actions';
      for (const [direction, text] of [[-1, 'Rotate left'], [1, 'Rotate right']]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = text;
        button.addEventListener('click', () => {
          const current = getState().pieces.find(value => value.id === item.id);
          if (current) apply({ type: 'pieceUpdate', id: item.id, fields: { facing: rotateFacing(current.facing, direction) } });
        });
        rotate.append(button);
      }
      popup.append(rotate);
    } else {
      const details = document.createElement('p');
      details.textContent = `Movement: ${item.mode} · TMM ${item.tmm} · Attack modifier ${item.attackMod} · Facing ${item.facing}`;
      popup.append(details);
    }
  } else if (editable) {
    const name = document.createElement('input');
    name.maxLength = 24;
    name.value = item.name;
    name.addEventListener('change', () => apply({ type: 'markerUpdate', id: item.id, fields: { name: name.value } }));
    addPopupField(popup, 'Name', name);
    const description = document.createElement('textarea');
    description.maxLength = 500;
    description.value = item.description;
    description.addEventListener('change', () => apply({ type: 'markerUpdate', id: item.id, fields: { description: description.value } }));
    addPopupField(popup, 'Description', description);
  } else {
    const description = document.createElement('p');
    description.textContent = item.description;
    popup.append(description);
  }

  if (actor.host === true && terrain.t === 'building') {
    const cf = document.createElement('input');
    cf.type = 'number';
    cf.min = '0';
    cf.max = String(terrain.cfMax);
    cf.step = '1';
    cf.value = String(terrain.cf);
    cf.addEventListener('change', () => apply({ type: 'buildingCf', c: item.c, r: item.r, cf: Number(cf.value) }));
    addPopupField(popup, 'Building current CF', cf);
  }
  if (editable) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = kind === 'piece' ? 'Delete piece' : 'Delete marker';
    remove.addEventListener('click', () => {
      apply({ type: kind === 'piece' ? 'pieceRemove' : 'markerRemove', id: item.id });
      closePopup();
      onDeleted();
    });
    popup.append(remove);
  }
}
