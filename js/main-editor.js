import { initializeBoard } from './render.js';

const canvas = document.querySelector('#board');
initializeBoard(canvas, { width: 30, height: 34 });
