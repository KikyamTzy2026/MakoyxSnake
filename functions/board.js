'use strict';
// Must stay identical to public/js/board-data.js (a test enforces this).
const LADDERS = { 3: 22, 8: 29, 20: 41, 28: 55, 36: 57, 51: 72, 63: 81, 71: 92 };
const SNAKES = { 17: 4, 32: 10, 48: 26, 62: 39, 74: 53, 88: 67, 95: 76, 98: 79 };
const CHARACTERS = ['boy','girl','cat','dog','rabbit','panda','fox','bear','penguin','robot','dinosaur','alien'];
const COLORS = ['#2979ff','#ff4fa3','#ff8c00','#8b5a2b','#8e24aa','#212121','#e02020','#1a237e','#00bcd4','#78909c','#1b8a3a','#aeea00']; // colour i belongs to character i
module.exports = { LADDERS, SNAKES, CHARACTERS, COLORS };
