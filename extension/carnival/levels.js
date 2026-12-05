/**
 * Booth data. `stars` are the score needed for 1, 2 and 3 stars; the first
 * one is the booth's target score and unlocks the next booth.
 * Values are first guesses, tuned for ages 5-10 (generous).
 */
export const BOOTHS = [
  {
    id: 'cans', name: 'Can Tower', emoji: '🥫', balls: 8, stars: [60, 110, 160],
    hint: 'Knock the cans off the shelf!', wall: '#2f6fd6', awning: ['#ff4b5c', '#ffffff'],
  },
  {
    id: 'ducks', name: 'Duck Pond', emoji: '🦆', balls: 10, stars: [80, 140, 200],
    hint: 'Hit the sliding ducks. Golden ducks are worth extra!', wall: '#16a3a3', awning: ['#ffd23f', '#ffffff'],
  },
  {
    id: 'balloons', name: 'Balloon Wall', emoji: '🎈', balls: 10, stars: [100, 170, 240],
    hint: 'Pop the floating balloons!', wall: '#8e4bd6', awning: ['#3aa0ff', '#ffffff'],
  },
  {
    id: 'puppets', name: 'Puppet Theater', emoji: '🎭', balls: 12, stars: [100, 170, 240],
    hint: 'Bop the puppets when they pop up. Don\'t hit Teddy, he\'s your friend!', wall: '#c43a6a', awning: ['#4fd67a', '#ffffff'],
  },
  {
    id: 'robot', name: 'Grand Finale', emoji: '🤖', balls: 15, stars: [150, 220, 300],
    hint: 'Hit the robot\'s glowing buttons in order: 1, 2, 3…', wall: '#3d3d78', awning: ['#ff9f1c', '#9b6bff'],
    // The robot's big flat tin chest faces the warm lamp head-on and glared
    // white at full strength; the sun and hemisphere light still light it.
    warmLight: 0.3,
  },
];

/** Plush prizes, unlocked by total stars across all booths. */
export const PLUSH = [
  { emoji: '🧸', name: 'Teddy', stars: 1 },
  { emoji: '🐰', name: 'Bunny', stars: 3 },
  { emoji: '🐸', name: 'Froggy', stars: 5 },
  { emoji: '🐼', name: 'Panda', stars: 7 },
  { emoji: '🦁', name: 'Lion', stars: 9 },
  { emoji: '🐙', name: 'Octopus', stars: 11 },
  { emoji: '🦄', name: 'Unicorn', stars: 13 },
  { emoji: '🐲', name: 'Dragon', stars: 15 },
];

/** Ball designs (painted in textures.js), unlocked by total stars. */
export const BALLS = [
  { id: 'classic', stars: 0 },
  { id: 'beach', stars: 2 },
  { id: 'stars', stars: 4 },
  { id: 'polka', stars: 6 },
  { id: 'candy', stars: 9 },
  { id: 'galaxy', stars: 12 },
];

export const POINTS = {
  can: 10,
  duck: 15,
  goldenDuck: 50,
  balloon: 10,
  starBalloon: 25,
  puppet: 20,
  teddy: -10,
  button: 30,
};

/** Hits in a row that earn a Rainbow Ball. */
export const RAINBOW_STREAK = 4;
export const RAINBOW_RADIUS = 1.0;
export const FREEZE_SECONDS = 5;
export const MAX_COMBO = 5;
