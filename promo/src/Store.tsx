import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, Img, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import hubMeta from '../public/textures/market/hub.json';
import take from '../public/textures/market/take.json';
import { Cam, Hub, SH, SW, Stage, U, camAt } from './Hub';
import { Grain, Logo, Room, Touch, Vignette, Words } from './parts';
import { C, FONT, IO, LAND, MOVE, OUT, mix, ramp } from './theme';
import { bar, beatF } from './timeline';
import { Sfx, cue, sfxFrom } from './sound';

// The store film: the marketplace, one extension installed with a tap, its widgets landing on the Hub.
// Same soundtrack, same bars as the launch film: the Install click falls on the drop at bar 4.

export const STORE_TOTAL = bar(11, 2);
const S = {
  store: { from: bar(0), to: bar(2) }, // the catalog in a browser window
  page: { from: bar(2), to: bar(4) }, // the extension's page, the pointer goes to Install
  fly: { from: bar(4), to: bar(5) }, // the icon flies into the Hub, the widgets land
  live: { from: bar(5), to: bar(7) }, // a habit ticked off with a tap
  grid: { from: bar(7), to: bar(9) }, // every extension in the store
  lockup: { from: bar(9), to: STORE_TOTAL },
};
const OPEN = bar(2); // click on "Take a look"
const CLICK = bar(4); // click on Install
const LIFT = 5; // frames the icon takes to lift off the page
const IMPACT = bar(4, 2); // the icon is swallowed by the Hub
const TAKE_FROM = bar(6) - take.tap.frame; // the tap on Walk lands on bar 6
const M = (f: string) => staticFile(`textures/market/${f}`);
const pad = (n: number) => String(n).padStart(4, '0');

type Line = { from: number; to: number; text: string; tall: string; accent?: string };
const LINES: Line[] = [
  { from: beatF(2), to: S.store.to - 4, text: 'Meet the DashHub store.', tall: 'Meet the|DashHub store.', accent: 'store.' },
  { from: S.page.from + beatF(1), to: CLICK - 2, text: 'Pick an extension. Tap Install.', tall: 'Pick an extension.|Tap Install.', accent: 'Install.' },
  { from: IMPACT + 4, to: bar(5, 3), text: 'Its widgets land on your Hub.', tall: 'Its widgets land|on your Hub.', accent: 'on your Hub.' },
  { from: bar(5, 3) + 4, to: S.live.to - 8, text: 'Tick off a habit with one tap.', tall: 'Tick off a habit|with one tap.', accent: 'one tap.' },
  { from: S.grid.from + beatF(1), to: S.grid.to - 8, text: 'From DashHub and the community. All free.', tall: 'From DashHub and|the community. All free.', accent: 'All free.' },
];

// ---------------------------------------------------------------- projecting a point of a Stage to the frame

const P = 2600;
/** Where the point (x, y) of a Stage's own plane, in Hub units from its focus origin, lands on the frame. */
function project(cam: Cam, x: number, y: number) {
  const rx = (cam.rx * Math.PI) / 180, ry = (cam.ry * Math.PI) / 180, k = cam.s / U;
  const px = (x - cam.fx) * U, py = (y - cam.fy) * U;
  const x1 = px * Math.cos(ry), z1 = -px * Math.sin(ry);
  const y2 = py * Math.cos(rx) - z1 * Math.sin(rx), z2 = py * Math.sin(rx) + z1 * Math.cos(rx);
  const d = P / (P - z2 * k);
  return { x: cam.x + x1 * k * d, y: cam.y + y2 * k * d, scale: k * d * U };
}

// ---------------------------------------------------------------- the browser window

const WW = 1600, WH = 900, BAR = 52; // the site's viewport and the window's title bar
const TAKE_A_LOOK = { x: 261, y: 437 }, INSTALL = { x: 311, y: 348 }, ICON = { x: 184, y: 197, size: 88 };
const local = (p: { x: number; y: number }) => ({ x: p.x - WW / 2, y: p.y + BAR - (WH + BAR) / 2 });

function windowCam(frame: number, portrait: boolean): Cam {
  const inst = local(INSTALL);
  if (!portrait) {
    return camAt(frame, [
      { f: 0, cam: {} },
      { f: S.store.to, cam: { s: 0.98, ry: -6, rx: -3 }, ease: IO },
      { f: S.page.from + beatF(2), cam: { s: 1.02, ry: -3 }, ease: IO },
      { f: CLICK, cam: { s: 1.42, rx: -2, ry: 7, fx: inst.x + 120, fy: inst.y + 40, y: 470 }, ease: MOVE },
      { f: IMPACT, cam: { s: 0.6, rx: -6, ry: 32, x: 470, y: 520, fx: inst.x + 260 }, ease: OUT },
      { f: S.fly.to, cam: { s: 0.52, ry: 38, x: 300 }, ease: IO },
    ], { s: 0.88, rx: -6, ry: -15, fx: 0, fy: 0, x: 960, y: 500 });
  }
  return camAt(frame, [
    { f: 0, cam: {} },
    { f: S.store.to, cam: { s: 0.76, ry: -5 }, ease: IO },
    { f: S.page.from + beatF(2), cam: { s: 0.78, ry: -3, fx: -180 }, ease: IO },
    { f: CLICK, cam: { s: 1.3, rx: -2, ry: 6, fx: inst.x + 90, fy: inst.y + 40, y: 980 }, ease: MOVE },
    { f: IMPACT, cam: { s: 0.5, rx: -22, ry: 6, y: 520, fx: inst.x + 400, fy: 0 }, ease: OUT },
    { f: S.fly.to, cam: { s: 0.44, rx: -28, y: 380 }, ease: IO },
  ], { s: 0.72, rx: -6, ry: -14, fx: 0, fy: 0, x: 540, y: 980 });
}

const Pointer: React.FC<{ x: number; y: number; press: number }> = ({ x, y, press }) => (
  <svg viewBox="0 0 24 24" style={{ position: 'absolute', left: x * U, top: y * U, width: 44 * U, height: 44 * U, transform: `scale(${1 - press * 0.14})`, transformOrigin: '0 0',
    filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.6))' }}>
    <path d="M3 2l7.2 18 2.5-7.4L20 10z" fill="#fff" stroke="#111" strokeWidth="1.3" strokeLinejoin="round" />
  </svg>
);

// The site is a dark page: on film it reads darker still, so its screenshots get the lift the launch film gave the editor.
const LIFT_UP: React.CSSProperties = { filter: 'brightness(1.32) contrast(1.04)' };

const Browser: React.FC<{ frame: number; portrait: boolean }> = ({ frame, portrait }) => {
  const cam = windowCam(frame, portrait);
  const enter = ramp(frame, 0, 14, OUT);
  const away = ramp(frame, CLICK + 2, IMPACT - CLICK + 6, IO);
  const gone = ramp(frame, IMPACT - 8, 12, IO);
  // The catalog scrolls back up to the hero, then the pointer opens the page and goes to Install.
  const scroll = mix(300, 0, ramp(frame, 4, bar(1, 1), MOVE)); // 300 keeps the viewport inside the 1200 px crop
  const onPage = ramp(frame, OPEN + 2, 9, OUT);
  const hover = frame >= bar(3, 2) + 4;
  const press = (at: number) => Math.min(ramp(frame, at - 2, 2, IO), 1 - ramp(frame, at, 5, IO));
  const a = ramp(frame, bar(1, 1), OPEN - bar(1, 1) - 1, MOVE), b = ramp(frame, OPEN + 10, bar(3, 2) + 4 - OPEN - 10, MOVE);
  const px = mix(mix(1050, TAKE_A_LOOK.x, a), INSTALL.x, b), py = mix(mix(760, TAKE_A_LOOK.y, a), INSTALL.y, b);
  const shown = Math.min(ramp(frame, bar(1), 8, IO), 1 - ramp(frame, CLICK + 3, 5, IO));
  return (
    <Stage cam={cam} style={{ opacity: Math.min(mix(0.5, 1, enter), 1 - gone), filter: away > 0 ? `blur(${away * 10}px) brightness(${1 - away * 0.45})` : undefined }}>
      <div style={{ position: 'absolute', left: (-WW / 2) * U, top: (-(WH + BAR) / 2 + (1 - enter) * 140) * U, width: WW * U, height: (WH + BAR) * U, borderRadius: 14 * U, overflow: 'hidden',
        background: '#120d11', boxShadow: `0 ${40 * U}px ${90 * U}px rgba(0,0,0,.7), 0 0 0 ${1 * U}px ${C.line}, 0 0 ${180 * U}px rgba(150,34,46,.55)` }}>
        {/* title bar: traffic dots and the address */}
        <div style={{ position: 'absolute', left: 0, top: 0, right: 0, height: BAR * U, background: '#1a1418', borderBottom: `${U}px solid ${C.line}`, display: 'flex', alignItems: 'center', gap: 9 * U, paddingLeft: 20 * U }}>
          {[0, 1, 2].map((i) => <div key={i} style={{ width: 12 * U, height: 12 * U, borderRadius: '50%', background: C.raise }} />)}
          <div style={{ position: 'absolute', left: '50%', top: 10 * U, height: 32 * U, width: 520 * U, transform: 'translateX(-50%)', borderRadius: 16 * U, background: '#0d0a0c',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: FONT, fontSize: 15 * U, color: C.text2, letterSpacing: '0.01em' }}>
            <span style={{ color: C.text }}>dashhub.alexistb.com</span>{onPage > 0.5 ? '/extensions/habit-streaks' : '/extensions'}
          </div>
        </div>
        <div style={{ position: 'absolute', left: 0, top: BAR * U, width: WW * U, height: WH * U, overflow: 'hidden' }}>
          <Img src={M('cat-top.png')} style={{ ...LIFT_UP, position: 'absolute', left: 0, top: -scroll * U, width: WW * U, opacity: 1 - onPage }} />
          {onPage > 0 && <Img src={M(hover ? 'page-hover.png' : 'page.png')} style={{ ...LIFT_UP, position: 'absolute', left: 0, top: (1 - onPage) * 40 * U, width: WW * U, opacity: onPage }} />}
        </div>
        {shown > 0 && <div style={{ position: 'absolute', left: 0, top: BAR * U, opacity: shown }}><Pointer x={px} y={py} press={Math.max(press(OPEN), press(CLICK))} /></div>}
        {/* the click on Install: a ring opens from the button */}
        {frame >= CLICK && frame < CLICK + 14 && (
          <div style={{ position: 'absolute', left: (INSTALL.x - 40) * U, top: (INSTALL.y + BAR - 40) * U, width: 80 * U, height: 80 * U, borderRadius: '50%',
            border: `${2 * U}px solid ${C.accentHi}`, opacity: 1 - ramp(frame, CLICK, 14, OUT), transform: `scale(${0.4 + ramp(frame, CLICK, 14, OUT) * 1.6})` }} />
        )}
      </div>
    </Stage>
  );
};

// ---------------------------------------------------------------- the Hub

const RAIL = hubMeta.rail[hubMeta.rail.length - 1];
const HIT = { x: RAIL.x + RAIL.w / 2, y: RAIL.y + RAIL.h / 2 }; // the new page's button on the rail: where the icon lands
const TILES = [...hubMeta.tiles].sort((a, b) => Math.hypot(a.x - HIT.x, a.y - HIT.y) - Math.hypot(b.x - HIT.x, b.y - HIT.y));
const fill: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: SW, height: SH };

const Screen: React.FC<{ frame: number }> = ({ frame }) => {
  if (frame < IMPACT) return <Img src={M('hub-home.png')} style={fill} />;
  if (frame >= TAKE_FROM) {
    const j = Math.min(take.frames - 1, frame - TAKE_FROM);
    return (
      <>
        <Img src={M(`take/${pad(j)}.jpg`)} style={fill} />
        {(() => {
          const seen = Math.min(ramp(j, take.tap.frame - 12, 6, IO), 1 - ramp(j, take.tap.frame + 3, 6, IO));
          const press = Math.min(ramp(j, take.tap.frame - 3, 3, IO), 1 - ramp(j, take.tap.frame + 1, 5, IO));
          return seen > 0 ? <Touch x={take.tap.x + 62} y={mix(take.tap.y + 66, take.tap.y + 36, ramp(j, take.tap.frame - 12, 9, OUT))} opacity={seen} press={press} ring={ramp(j, take.tap.frame, 8, OUT)} /> : null;
        })()}
      </>
    );
  }
  // The new page opens from the point of impact: a disc of the new screen with a lit edge, then the tiles light up in turn.
  const r = ramp(frame, IMPACT, 13, OUT) * 1250;
  const edge = 1 - ramp(frame, IMPACT + 4, 12, IO);
  return (
    <>
      <Img src={M('hub-home.png')} style={fill} />
      <div style={{ ...fill, clipPath: `circle(${r}px at ${HIT.x}px ${HIT.y}px)` }}>
        <Img src={M('hub-habits-back.png')} style={fill} />
        <Img src={M('hub-habits.png')} style={{ ...fill, opacity: 0.22 }} />
        {TILES.map((t, i) => {
          const at = IMPACT + 1 + i * 2;
          const stroke = ramp(frame, at, 9, IO);
          const p = ramp(frame, at + 5, 10, LAND);
          const cool = ramp(frame, at + 14, 16, IO);
          const round = 2 * (t.w + t.h) - 8 * 14 + 2 * Math.PI * 14;
          return (
            <React.Fragment key={t.id}>
              <div style={{ position: 'absolute', left: t.x, top: t.y, width: t.w, height: t.h, borderRadius: 14, overflow: 'hidden',
                opacity: Math.min(1, p * 1.4), transform: `scale(${mix(0.86, 1, Math.min(1, p))})` }}>
                <Img src={M('hub-habits.png')} style={{ position: 'absolute', left: -t.x, top: -t.y, width: SW, height: SH, maxWidth: 'none' }} />
              </div>
              {stroke > 0 && cool < 1 && (
                <svg style={{ position: 'absolute', left: t.x - 2, top: t.y - 2, overflow: 'visible' }} width={t.w + 4} height={t.h + 4}>
                  <rect x={2} y={2} width={t.w} height={t.h} rx={14} fill="none" stroke={C.accentHi} strokeWidth={2.2} opacity={stroke * (1 - cool) * 0.7} strokeDasharray={`${stroke * round} ${round}`} />
                  {stroke < 1 && <rect x={2} y={2} width={t.w} height={t.h} rx={14} fill="none" stroke="#ffd9d6" strokeWidth={3.2} strokeLinecap="round"
                    strokeDasharray={`${round * 0.2} ${round}`} strokeDashoffset={-stroke * round * 0.8} style={{ filter: `drop-shadow(0 0 5px ${C.accentHi})` }} />}
                </svg>
              )}
            </React.Fragment>
          );
        })}
      </div>
      {edge > 0 && <div style={{ position: 'absolute', left: HIT.x - r, top: HIT.y - r, width: r * 2, height: r * 2, borderRadius: '50%', opacity: edge,
        border: `3px solid ${C.accentHi}`, boxShadow: `0 0 24px ${C.accentHi}, inset 0 0 30px rgba(229,113,117,.5)` }} />}
      {/* the rail button receives the icon: a pulse, the bezier card's +12 % */}
      {frame < IMPACT + 16 && <div style={{ position: 'absolute', left: RAIL.x, top: RAIL.y, width: RAIL.w, height: RAIL.h, borderRadius: 12, background: 'rgba(255,217,214,.9)',
        boxShadow: `0 0 26px ${C.accentHi}`, opacity: 1 - ramp(frame, IMPACT, 16, IO), transform: `scale(${1 + 0.12 * Math.sin(Math.PI * ramp(frame, IMPACT, 10, IO))})` }} />}
      {frame < IMPACT + 14 && <div style={{ position: 'absolute', left: HIT.x - 40, top: HIT.y - 40, width: 80, height: 80, borderRadius: '50%', border: `3px solid #ffd9d6`,
        opacity: 1 - ramp(frame, IMPACT, 14, OUT), transform: `scale(${0.5 + ramp(frame, IMPACT, 14, OUT) * 1.8})` }} />}
    </>
  );
};

const focus = (x: number, y: number) => ({ fx: x - SW / 2, fy: y - SH / 2 });
function hubCam(frame: number, portrait: boolean): Cam {
  const tap = { ...focus(take.tap.x + 120, take.tap.y - 70) };
  if (!portrait) {
    return camAt(frame, [
      { f: CLICK, cam: {} },
      { f: IMPACT, cam: { s: 0.96, ry: -16, rx: -5, x: 1190, y: 520 }, ease: OUT },
      { f: S.fly.to, cam: { s: 0.99, ry: -12, x: 1110 }, ease: IO },
      { f: S.live.from + beatF(3), cam: { s: 1.02, ry: -4, rx: -3, x: 960, y: 480, fy: 0 }, ease: MOVE },
      { f: bar(6), cam: { s: 1.5, ry: 3, rx: -2, ...tap, y: 470 }, ease: MOVE },
      { f: S.live.to, cam: { s: 1.6, ry: 7 }, ease: IO },
    ], { s: 0.7, rx: -8, ry: -34, fx: 0, fy: 20, x: 2350, y: 560 });
  }
  return camAt(frame, [
    { f: CLICK, cam: {} },
    { f: IMPACT, cam: { s: 0.86, rx: -9, ry: -8, y: 1250 }, ease: OUT },
    { f: S.fly.to, cam: { s: 0.9, ry: -6, y: 1060 }, ease: IO },
    { f: S.live.from + beatF(3), cam: { s: 0.9, rx: -3, ry: -2, y: 1000, fy: 0 }, ease: MOVE },
    { f: bar(6), cam: { s: 0.98, ry: 3, rx: -2, fx: 34, fy: tap.fy, y: 1000 }, ease: MOVE },
    { f: S.live.to, cam: { s: 1.03, ry: 5 }, ease: IO },
  ], { s: 0.7, rx: -14, ry: -10, fx: 0, fy: 20, x: 540, y: 2500 });
}

const Device: React.FC<{ frame: number; portrait: boolean }> = ({ frame, portrait }) => {
  const cam = hubCam(frame, portrait);
  // The screen flares when the icon lands, the room's light with it.
  const flare = Math.max(0, 1 - ramp(frame, IMPACT, 24, IO)) * (frame >= IMPACT ? 1 : 0);
  const leave = ramp(frame, S.live.to - 9, 9, IO);
  return (
    <Stage cam={cam} style={{ opacity: 1 - leave, filter: leave > 0 ? `blur(${leave * 16}px)` : undefined }}>
      <Hub lit={0.8 + 0.2 * ramp(frame, CLICK, 20, IO) + flare * 0.35}><Screen frame={frame} /></Hub>
    </Stage>
  );
};

// ---------------------------------------------------------------- the icon's flight (shot card bezier-source-converge-merge)

const cubic = (a: number, b: number, c: number, d: number, t: number) => { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; };
// Softer start than the card's inOutCubic: the flight here is 0.6 s, a cubic start would read as a stall after the lift.
const inOutQuad = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

const Flight: React.FC<{ frame: number; portrait: boolean }> = ({ frame, portrait }) => {
  const { width, height } = useVideoConfig();
  if (frame < CLICK || frame > IMPACT + 12) return null;
  const from = project(windowCam(Math.min(frame, CLICK + LIFT), portrait), local(ICON).x, local(ICON).y); // follows the page until the icon leaves it
  const to = project(hubCam(frame, portrait), HIT.x - SW / 2, HIT.y - SH / 2);
  const size0 = ICON.size * from.scale, sizeEnd = RAIL.w * to.scale;
  // Lift: the icon comes off the page, bigger, lit from below.
  const lift = ramp(frame, CLICK, LIFT, LAND);
  // It comes off the page towards the lens, so it leaves the frame's edge for its middle.
  const lifted = { x: mix(from.x, width / 2, 0.1 * lift), y: mix(from.y, height * 0.42, 0.25 * lift) };
  // The arc: over the top of both, so the icon falls into the Hub rather than sliding to it.
  const c1 = portrait ? { x: lifted.x + 260, y: lifted.y + 80 } : { x: lifted.x + 300, y: Math.max(150, lifted.y - 200) };
  const c2 = portrait ? { x: to.x + 320, y: to.y - 520 } : { x: to.x - 260, y: Math.max(150, to.y - 300) };
  const at = (t: number) => ({ x: cubic(lifted.x, c1.x, c2.x, to.x, t), y: cubic(lifted.y, c1.y, c2.y, to.y, t) });
  const conv = inOutQuad(ramp(frame, CLICK + LIFT, IMPACT - CLICK - LIFT, (n) => n));
  // Three-stage size, as the shot card: slow slimming for three quarters, then swallowed in the last quarter.
  const big = Math.max(size0 * 1.4, portrait ? 150 : 120), mid = Math.max(sizeEnd * 1.6, big * 0.5), last = sizeEnd * 0.8;
  const size = frame < CLICK + LIFT ? mix(size0, big, lift) : conv < 0.75 ? mix(big, mid, conv / 0.75) : mix(mid, last, (conv - 0.75) / 0.25); // it reaches the rail button, and the pulse there swallows it
  const pos = frame < CLICK + LIFT ? lifted : at(conv);
  const spin = (frame < CLICK + LIFT ? -6 * lift : mix(-6, 14, conv));
  const N = 48;
  const trail = Array.from({ length: N + 1 }, (_, i) => at((i / N) * conv));
  const erase = ramp(frame, IMPACT - 2, 12, OUT);
  const path = trail.slice(Math.floor(erase * N)).map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {conv > 0 && trail.length > 1 && (
        <svg style={{ position: 'absolute', inset: 0, overflow: 'visible' }} width="100%" height="100%">
          <path d={path} fill="none" stroke={C.accentHi} strokeWidth={5} strokeLinecap="round" opacity={0.85 * (1 - erase)} style={{ filter: `drop-shadow(0 0 10px ${C.accentHi})` }} />
          <path d={path} fill="none" stroke="#ffe7e4" strokeWidth={1.6} strokeLinecap="round" opacity={0.9 * (1 - erase)} />
        </svg>
      )}
      {size > 0.5 && frame <= IMPACT && (
        <>
          {/* light under the lifted icon */}
          <div style={{ position: 'absolute', left: pos.x - size * 1.1, top: pos.y - size * 1.1, width: size * 2.2, height: size * 2.2, borderRadius: '50%',
            background: 'radial-gradient(closest-side, rgba(229,113,117,.55), rgba(229,113,117,0))', opacity: Math.min(1, lift * 1.4) }} />
          <Img src={M('logo.png')} style={{ position: 'absolute', left: pos.x - size / 2, top: pos.y - size / 2, width: size, height: size, borderRadius: size * 0.24,
            transform: `rotate(${spin}deg)`, boxShadow: `0 ${size * 0.25}px ${size * 0.5}px rgba(0,0,0,.55), 0 0 ${size * 0.4}px rgba(229,113,117,.6)` }} />
        </>
      )}
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- every extension in the store, as a wall going by

const Wall: React.FC<{ frame: number; portrait: boolean }> = ({ frame, portrait }) => {
  const f = frame - S.grid.from;
  const len = S.grid.to - S.grid.from;
  const enter = ramp(f, 0, 14, OUT), leave = ramp(f, len - 9, 9, IO);
  const t = ramp(f, 0, len, (n) => n);
  const GW = 1600, GH = 2040;
  const cam: Cam = portrait
    ? { s: mix(0.9, 1.0, t), rx: 26, ry: mix(-12, -4, t), fx: mix(-160, 120, t), fy: mix(-860, -280, IO(t)), x: 540, y: 980 }
    : { s: mix(1.0, 1.1, t), rx: 28, ry: mix(-16, -6, t), fx: mix(-120, 80, t), fy: mix(-820, -330, IO(t)), x: 960, y: 500 };
  return (
    <Stage cam={cam} style={{ opacity: Math.min(enter, 1 - leave), filter: leave > 0 ? `blur(${leave * 14}px)` : undefined }}>
      <div style={{ position: 'absolute', left: (-GW / 2) * U, top: (-GH / 2) * U, width: GW * U, height: GH * U, borderRadius: 20 * U, overflow: 'hidden',
        boxShadow: `0 0 ${160 * U}px rgba(107,26,34,.4)` }}>
        <Img src={M('cat-grid.png')} style={{ ...LIFT_UP, width: '100%', height: '100%' }} />
      </div>
    </Stage>
  );
};

// ---------------------------------------------------------------- the name

type LockupText = { from: number; line: string; tall: string; accent: string; sub: string; subTall: string };
const STORE_LOCKUP: LockupText = { from: S.lockup.from, line: 'New widgets, one tap away.', tall: 'New widgets,|one tap away.', accent: 'one tap away.', sub: 'Free to install · publish your own', subTall: 'Free · publish your own' };

export const Lockup: React.FC<{ frame: number; portrait: boolean; text?: LockupText }> = ({ frame, portrait, text = STORE_LOCKUP }) => {
  const g = frame - text.from;
  const ms = ((g + 8) / 30) * 1000; // the plate is already coming up as the wall leaves
  const logo = portrait ? 230 : 210;
  return (
    <AbsoluteFill style={{ display: 'grid', placeItems: 'center', fontFamily: FONT }}>
      <div style={{ position: 'absolute', width: portrait ? 900 : 1300, height: portrait ? 900 : 760, borderRadius: '50%', opacity: interpolate(g, [0, 10, 22], [0, 0.55, 0.3], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }),
        background: 'radial-gradient(closest-side, rgba(213,43,62,.5), rgba(107,26,34,.22) 55%, rgba(8,7,13,0))' }} />
      <div style={{ display: 'grid', justifyItems: 'center', rowGap: portrait ? 40 : 28, transform: `translateY(${portrait ? -40 : -10}px) scale(${1 + ramp(g, 30, 160, IO) * 0.025})` }}>
        <div style={{ display: 'flex', flexDirection: portrait ? 'column' : 'row', alignItems: 'center', gap: portrait ? 34 : 40 }}>
          <Logo size={logo} ms={ms} />
          <div style={{ display: 'flex', fontSize: portrait ? 176 : 190, fontWeight: 600, letterSpacing: '-0.035em', lineHeight: 1, color: '#f1ebe8' }}>
            {[...'DashHub'].map((ch, i) => {
              const p = ramp(g, 16 + i * 1.8, 10, OUT);
              return <span key={i} style={{ display: 'inline-block', opacity: p, transform: `translateY(${(1 - p) * 0.2}em) scale(${mix(1.16, 1, p)})`, filter: p < 1 ? `blur(${(1 - p) * 9}px)` : undefined }}>{ch}</span>;
            })}
          </div>
        </div>
        <Words text={portrait ? text.tall : text.line} accent={text.accent} frame={g} from={beatF(3)} size={portrait ? 70 : 66} maxWidth={portrait ? 900 : 1600} />
        <div style={{ height: 3, width: 240, borderRadius: 2, background: C.accentHi, transform: `scaleX(${ramp(g, beatF(4.5), 14, OUT)})` }} />
        <div style={{ display: 'grid', justifyItems: 'center', rowGap: 14, opacity: ramp(g, beatF(5), 16, OUT), transform: `translateY(${(1 - ramp(g, beatF(5), 16, OUT)) * 16}px)` }}>
          <div style={{ fontSize: portrait ? 50 : 48, fontWeight: 500, color: C.text, letterSpacing: '-0.01em' }}>dashhub.alexistb.com</div>
          <div style={{ fontSize: portrait ? 38 : 36, color: C.text2, textAlign: 'center', lineHeight: 1.3 }}>{portrait ? text.subTall : text.sub}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- captions and sound

const Captions: React.FC<{ frame: number; portrait: boolean }> = ({ frame, portrait }) => {
  const { width, height } = useVideoConfig();
  const line = LINES.find((c) => frame >= c.from - 2 && frame < c.to);
  const band = frame < S.grid.to ? Math.min(ramp(frame, 6, 14, IO), 1 - ramp(frame, S.grid.to - 9, 9, IO)) : 0;
  return (
    <>
      {band > 0 && <AbsoluteFill style={{ opacity: band, background: portrait
        ? 'linear-gradient(180deg, rgba(8,7,13,.94) 0%, rgba(8,7,13,.82) 22%, rgba(8,7,13,0) 34%)'
        : 'linear-gradient(0deg, rgba(8,7,13,.97) 0%, rgba(8,7,13,.9) 14%, rgba(8,7,13,.5) 23%, rgba(8,7,13,0) 32%)' }} />}
      {line && (
        <div style={{ position: 'absolute', left: 0, width, ...(portrait ? { top: 240 } : { top: height - 172 }), display: 'grid', justifyItems: 'center' }}>
          <Words text={portrait ? line.tall : line.text} accent={line.accent} frame={frame} from={line.from} to={line.to} size={portrait ? 80 : 62} maxWidth={width - (portrait ? 140 : 200)} />
        </div>
      )}
    </>
  );
};

const tile = (i: number) => IMPACT + 1 + i * 2 + 6;
export const STORE_SFX: Sfx[] = [
  cue('swish', 6, 0.36, 'the window comes up'),
  cue('mouse', OPEN, 0.85, 'click on Take a look'),
  cue('swish', OPEN + 3, 0.34, 'the page opens'),
  cue('riser', CLICK, 0.46, 'build into the click'),
  cue('mouse', CLICK, 0.9, 'click on Install'),
  cue('drop', CLICK, 0.3, 'the drop'),
  cue('whoosh', CLICK + LIFT + 12, 0.36, 'the icon flies'),
  cue('thud', IMPACT, 0.5, 'the icon lands in the Hub'),
  cue('ping', IMPACT + 1, 0.42, 'the new page opens'),
  ...TILES.map((_, i) => cue(i % 2 ? 'swish' : 'relay', tile(i), (i % 2 ? 0.32 : 0.2) - i * 0.015, `tile ${i + 1} lights up`)),
  cue('flip', bar(6), 0.55, 'tap on Walk'),
  cue('whoosh', S.grid.from + 4, 0.26, 'the wall of extensions'),
  cue('riser', S.lockup.from, 0.42, 'build into the name'),
  cue('drop', S.lockup.from, 0.3, 'logo lands'),
  cue('ping', S.lockup.from + beatF(4.5) + 4, 0.5, 'rule under the tagline'),
];

// ---------------------------------------------------------------- the film

export const StoreFilm: React.FC<{ bgm: boolean }> = ({ bgm }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const portrait = height > width;
  const [font] = useState(() => delayRender('font'));
  useEffect(() => {
    const face = new FontFace('Google Sans Flex', `url(${staticFile('fonts/GoogleSansFlex.woff2')}) format('woff2')`, { weight: '400 700' });
    face.load().then((loaded) => document.fonts.add(loaded), () => undefined).then(() => continueRender(font));
  }, [font]);
  const fadeOut = ramp(frame, STORE_TOTAL - 16, 16, IO);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ opacity: 1 - fadeOut }}>
        <Room frame={frame} warmth={mix(0.8, 1, ramp(frame, 0, 40, IO))} dust={frame >= S.grid.from && frame < S.lockup.from ? 0.5 : 1} />
        {frame < S.fly.to && <Browser frame={frame} portrait={portrait} />}
        {frame >= CLICK && frame < S.live.to && <Device frame={frame} portrait={portrait} />}
        <Flight frame={frame} portrait={portrait} />
        {frame >= S.grid.from && frame < S.grid.to && <Wall frame={frame} portrait={portrait} />}
        {frame >= S.lockup.from - 8 && <Lockup frame={frame} portrait={portrait} />}
        <Vignette />
        <Captions frame={frame} portrait={portrait} />
        <Grain frame={frame} />
      </AbsoluteFill>
      {bgm && <Audio src={staticFile('audio/bgm.wav')} volume={(f) => 0.55 * interpolate(f, [bar(10, 2), STORE_TOTAL - 2], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />}
      {STORE_SFX.map((s, i) => (
        <Sequence key={i} from={sfxFrom(s)} durationInFrames={s.frames} layout="none">
          <Audio src={staticFile(`audio/sfx/${s.src}`)} volume={s.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
