import { Easing, interpolate } from 'remotion';

// DashHub's own tokens (DESIGN.md). The film adds nothing to this palette.
export const C = {
  ground: '#08070d', shell: '#15121c', tile: '#1a191f', raise: '#27252e', line: '#36313e',
  accent: '#6b1a22', accentHi: '#e57175', onAccent: '#f1e7e4', text: '#d8d0cd', text2: '#a0978f',
  red: '#d52b3e', coral: '#f64f4d', slate: '#90939f',
};
export const FONT = '"Google Sans Flex", "Google Sans", "Segoe UI", Roboto, system-ui, sans-serif';

// One motion voice for the whole film, taken from the product's logo animation.
export const OUT = Easing.bezier(0.16, 1, 0.3, 1);
export const IO = Easing.bezier(0.33, 0, 0.2, 1);
export const MOVE = Easing.bezier(0.5, 0, 0.15, 1);
export const LAND = Easing.bezier(0.34, 1.4, 0.44, 1);

export const ramp = (frame: number, from: number, length: number, easing: (n: number) => number = OUT) =>
  interpolate(frame, [from, from + length], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing });
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
// Deterministic pseudo-random from an index.
export const hash = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
