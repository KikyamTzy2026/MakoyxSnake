// Must stay identical to functions/board.js (a test enforces this). Display only: the server decides every move.
export const LADDERS = { 3: 22, 8: 29, 20: 41, 28: 55, 36: 57, 51: 72, 63: 81, 71: 92 };
export const SNAKES = { 17: 4, 32: 10, 48: 26, 62: 39, 74: 53, 88: 67, 95: 76, 98: 79 };
export const CHARACTERS = ['boy','girl','cat','dog','rabbit','panda','fox','bear','penguin','robot','dinosaur','alien'];
export const COLORS = ['#2979ff','#ff4fa3','#ff8c00','#8b5a2b','#8e24aa','#212121','#e02020','#1a237e','#00bcd4','#78909c','#1b8a3a','#aeea00']; // colour i belongs to character i
/** Column / row-from-top of a square 1..100 on the serpentine board. */
export function squareToCell(n) {
  const r = Math.floor((n - 1) / 10), i = (n - 1) % 10;
  return { col: r % 2 === 0 ? i : 9 - i, row: 9 - r };
}
