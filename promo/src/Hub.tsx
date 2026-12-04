import React from 'react';
import { AbsoluteFill } from 'remotion';
import { mix } from './theme';

// A Nest Hub drawn in CSS 3D. One unit is one pixel of the Hub's own 1024x600 screen.
// Everything is laid out at U times that size and the camera scales it down, so the browser
// rasterises the screen at twice its size and close-ups stay sharp.
export const U = 2;
export const SW = 1024, SH = 600;
const BX = 62, BY = 46; // bezel
const DESK = SH / 2 + BY + 74; // where the base meets the desk, below the screen centre

export type Cam = { s: number; rx: number; ry: number; fx: number; fy: number; x: number; y: number };
export type Key = { f: number; cam: Partial<Cam>; ease?: (n: number) => number };

/** Camera at `frame` from keyframes that each only name what changes. */
export function camAt(frame: number, keys: Key[], start: Cam): Cam {
  let cam = start;
  for (let i = 0; i < keys.length; i++) {
    const next = { ...cam, ...keys[i].cam };
    const from = i === 0 ? keys[0].f : keys[i - 1].f;
    if (frame >= keys[i].f) { cam = next; continue; }
    const t = Math.min(1, Math.max(0, (frame - from) / Math.max(1, keys[i].f - from)));
    const e = (keys[i].ease ?? ((n: number) => n))(t);
    const out = {} as Cam;
    for (const k of Object.keys(cam) as (keyof Cam)[]) out[k] = mix(cam[k], next[k], e);
    return out;
  }
  return cam;
}

const abs = (left: number, top: number, width: number, height: number): React.CSSProperties =>
  ({ position: 'absolute', left: left * U, top: top * U, width: width * U, height: height * U });

/** The scene: a perspective camera looking at the point (fx, fy) of the Hub's screen, measured from its centre. */
export const Stage: React.FC<{ cam: Cam; style?: React.CSSProperties; children: React.ReactNode }> = ({ cam, style, children }) => (
  <AbsoluteFill style={{ perspective: 2600, perspectiveOrigin: `${cam.x}px ${cam.y}px`, ...style }}>
    <div style={{ position: 'absolute', left: cam.x, top: cam.y, width: 0, height: 0, transformStyle: 'preserve-3d',
      transform: `scale(${cam.s / U}) rotateX(${cam.rx}deg) rotateY(${cam.ry}deg) translate3d(${-cam.fx * U}px, ${-cam.fy * U}px, 0)` }}>
      {children}
    </div>
  </AbsoluteFill>
);

/** `lit` is how bright the screen is, 0 to 1: it lights the bezel, the base and the desk. */
export const Hub: React.FC<{ lit: number; children?: React.ReactNode }> = ({ lit, children }) => {
  const W = SW + BX * 2, H = SH + BY * 2;
  const bezel = 0.22 + 0.5 * lit;
  return (
    <>
      {/* desk: a dark surface that only exists where the screen's light falls on it */}
      <div style={{ ...abs(-1500, DESK - 1100, 3000, 2200), transform: 'rotateX(90deg)',
        background: `radial-gradient(ellipse 26% 31% at 50% 59%, rgba(229,113,117,${0.34 * lit}), rgba(107,26,34,${0.3 * lit}) 45%, rgba(8,7,13,0) 100%), radial-gradient(ellipse 19% 12% at 50% 48%, rgba(0,0,0,.96) 30%, rgba(0,0,0,0) 100%), radial-gradient(closest-side, #0b0a10 55%, rgba(11,10,16,0) 100%)` }} />
      {/* light on the wall behind */}
      <div style={{ ...abs(-900, -700, 1800, 1300), transform: `translateZ(${-420 * U}px)`,
        background: `radial-gradient(closest-side, rgba(150,34,46,${0.5 * lit}), rgba(107,26,34,${0.16 * lit}) 55%, rgba(8,7,13,0) 100%)` }} />
      {/* fabric base */}
      <div style={{ ...abs(-390, 150, 780, DESK - 150), transform: `translateZ(${-120 * U}px)`, borderRadius: `${60 * U}px ${60 * U}px ${90 * U}px ${90 * U}px`,
        backgroundColor: '#8d8782', backgroundImage: `radial-gradient(circle at ${1.2 * U}px ${1.2 * U}px, rgba(0,0,0,.42) ${0.9 * U}px, transparent ${1.5 * U}px), linear-gradient(180deg, rgba(0,0,0,.55), rgba(0,0,0,.15) 60%, rgba(0,0,0,.5)), linear-gradient(90deg, rgba(0,0,0,.6), rgba(0,0,0,0) 28%, rgba(255,255,255,.1) 50%, rgba(0,0,0,0) 72%, rgba(0,0,0,.6))`,
        backgroundSize: `${4 * U}px ${4 * U}px, 100% 100%, 100% 100%`, filter: `brightness(${0.2 + 0.5 * lit})` }} />
      <div style={{ ...abs(-372, 190, 744, DESK - 190), transform: `translateZ(${-40 * U}px)`, borderRadius: `${40 * U}px ${40 * U}px ${80 * U}px ${80 * U}px`,
        backgroundColor: '#8d8782', backgroundImage: `radial-gradient(circle at ${1.2 * U}px ${1.2 * U}px, rgba(0,0,0,.42) ${0.9 * U}px, transparent ${1.5 * U}px), linear-gradient(180deg, rgba(0,0,0,.7), rgba(0,0,0,.2) 70%, rgba(0,0,0,.55)), linear-gradient(90deg, rgba(0,0,0,.6), rgba(0,0,0,0) 28%, rgba(255,255,255,.1) 50%, rgba(0,0,0,0) 72%, rgba(0,0,0,.6))`,
        backgroundSize: `${4 * U}px ${4 * U}px, 100% 100%, 100% 100%`, filter: `brightness(${0.2 + 0.5 * lit})` }} />
      {/* the panel's edge, as a few stacked slices */}
      {[5, 4, 3, 2, 1].map((i) => (
        <div key={i} style={{ ...abs(-W / 2, -H / 2, W, H), borderRadius: 54 * U, transform: `translateZ(${-i * 3 * U}px)`, background: '#9b958f', filter: `brightness(${bezel * 0.55})` }} />
      ))}
      {/* front glass with its chalk bezel */}
      <div style={{ ...abs(-W / 2, -H / 2, W, H), borderRadius: 54 * U, filter: `brightness(${bezel})`,
        background: 'linear-gradient(165deg, #e9e4dd 0%, #d6d0c9 55%, #c3bdb6 100%)',
        boxShadow: `inset 0 ${1.5 * U}px ${1 * U}px rgba(255,255,255,.85), inset ${1.5 * U}px 0 ${1 * U}px rgba(255,255,255,.35), inset 0 ${-3 * U}px ${5 * U}px rgba(0,0,0,.28), inset ${-2 * U}px 0 ${4 * U}px rgba(0,0,0,.14)` }}>
        {/* ambient light sensor and far-field mics */}
        {[-34, 0, 34].map((dx) => <div key={dx} style={{ position: 'absolute', left: (W / 2 + dx - (dx ? 2.5 : 5)) * U, top: (BY / 2 - (dx ? 2.5 : 5)) * U,
          width: (dx ? 5 : 10) * U, height: (dx ? 5 : 10) * U, borderRadius: '50%', background: dx ? '#77716c' : '#2a2725' }} />)}
      </div>
      {/* screen */}
      <div style={{ ...abs(-SW / 2, -SH / 2, SW, SH), transform: 'translateZ(1px)', borderRadius: 9 * U, overflow: 'hidden', background: '#040306',
        boxShadow: `0 0 ${46 * U}px rgba(229,113,117,${0.2 * lit}), 0 0 0 ${1 * U}px rgba(0,0,0,.55)` }}>
        <div style={{ position: 'relative', width: SW, height: SH, zoom: U }}>{children}</div>
        {/* glass */}
        <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(118deg, rgba(255,255,255,.1) 0%, rgba(255,255,255,.03) 24%, rgba(255,255,255,0) 38%, rgba(255,255,255,0) 82%, rgba(255,255,255,.035) 100%)',
          boxShadow: `inset 0 0 ${10 * U}px rgba(0,0,0,.6)` }} />
      </div>
    </>
  );
};
