const FACE_ROTATIONS = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
const ANIMATION_MS = 900;
const HISTORY_LIMIT = 8;

// Unbiased 1-6 from crypto bytes: values 252-255 are discarded so every face is equally likely.
export function rollValues(count, getBytes = bytes => crypto.getRandomValues(bytes)) {
  const values = [];
  while (values.length < count) {
    for (const byte of getBytes(new Uint8Array(8))) {
      if (byte < 252 && values.length < count) values.push((byte % 6) + 1);
    }
  }
  return values;
}

export function isValidDiceCount(count) {
  return count === 1 || count === 2;
}

function buildDie() {
  const die = document.createElement('div');
  die.className = 'die';
  const faces = [[1, 'rotateY(0deg)'], [2, 'rotateY(90deg)'], [3, 'rotateX(90deg)'], [4, 'rotateX(-90deg)'], [5, 'rotateY(-90deg)'], [6, 'rotateY(180deg)']];
  for (const [value, transform] of faces) {
    const face = document.createElement('div');
    face.className = 'die-face';
    face.style.transform = `${transform} translateZ(var(--die-half))`;
    face.textContent = String(value);
    die.append(face);
  }
  return die;
}

// Everyone receives the same host-generated values, so the animation only has to land on them.
export function createDiceRoller({ stage, log, onRoll }) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const history = [];

  function show(roll, color) {
    stage.replaceChildren();
    const dice = roll.values.map(() => buildDie());
    stage.append(...dice);
    dice.forEach((die, index) => {
      const [x, y] = FACE_ROTATIONS[roll.values[index]];
      const final = `rotateX(${x}deg) rotateY(${y}deg)`;
      if (reduced.matches) {
        die.style.transform = final;
        return;
      }
      const spin = 720 + index * 360;
      die.animate([{ transform: `rotateX(${spin}deg) rotateY(${spin + 180}deg)` }, { transform: final }], { duration: ANIMATION_MS, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'forwards' });
    });
    const total = roll.values.reduce((sum, value) => sum + value, 0);
    const text = `${roll.name} rolled ${roll.values.join(' + ')}${roll.values.length > 1 ? ` = ${total}` : ''}`;
    history.unshift({ text, color });
    history.length = Math.min(history.length, HISTORY_LIMIT);
    log.replaceChildren(...history.map(entry => {
      const item = document.createElement('li');
      item.textContent = entry.text;
      if (entry.color) item.style.borderLeft = `4px solid ${entry.color}`;
      return item;
    }));
  }

  for (const button of document.querySelectorAll('[data-dice]')) {
    button.addEventListener('click', () => onRoll(Number(button.dataset.dice)));
  }
  return { show };
}
