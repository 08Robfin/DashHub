import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, Img, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import auto from '../public/textures/auto/auto.json';
import { Cam, Hub, SH, SW, Stage, U, camAt } from './Hub';
import { Grain, Room, Vignette, Words } from './parts';
import { Lockup } from './Store';
import { C, FONT, IO, MOVE, OUT, mix, ramp } from './theme';
import { Sfx, cue, sfxFrom } from './sound';

// The automations film, 9:16 only: an automation built click by click in the real editor (capture/automations.mjs),
// the Hub answering when Steam opens, then every automation firing on its own.
// Its own soundtrack: "Curiosity" by Diego Nava, 80 BPM, cut from 6.02 s so the full band comes in at bar 2.

const BEAT_SEC = 0.749939;
const beatF = (beats: number) => Math.round(beats * BEAT_SEC * 30);
const bar = (bars: number, beats = 0) => beatF(bars * 4 + beats);

export const AUTO_TOTAL = bar(8);
const S = {
  hook: { from: 0, to: bar(1) },
  build: { from: bar(1), to: bar(4) },
  hub: { from: bar(4), to: bar(5) },
  list: { from: bar(5), to: bar(6) },
  lockup: { from: bar(6), to: AUTO_TOTAL },
};

// ---------------------------------------------------------------- the clicks, each one swaps to the editor's next real state

const P = auto.steps;
type Click = { at: number; x: number; y: number; to: string };
const CLICKS: Click[] = [
  { at: bar(1, 2), ...P.list.newBtn, to: 'new' },
  { at: bar(2), ...P.new.condKind, to: 'kind' },
  { at: bar(2, 2), ...P.kind.variable!, to: 'cond' },
  { at: bar(3), ...P.cond.addAction, to: 'act1' },
  { at: bar(3, 1), ...P.act1.addAction, to: 'act2' },
  { at: bar(3, 2), ...P.act2.addAction, to: 'act3' },
];
const shotAt = (frame: number) => CLICKS.filter((c) => frame >= c.at).pop()?.to ?? 'list';
const ROWS = P.act3.rows.map((r) => r!.y); // the actions in THEN, in the order they are added

type Line = { from: number; to: number; tall: string; accent: string };
const LINES: Line[] = [
  { from: beatF(1), to: S.hook.to - 4, tall: 'Ever wanted your PC|to do things on its own?', accent: 'on its own?' },
  { from: S.build.from + 4, to: bar(2) - 4, tall: 'Build an automation|in a few clicks.', accent: 'in a few clicks.' },
  { from: bar(2) + 4, to: bar(3) - 4, tall: 'Pick what starts it:|an app, a time, a value.', accent: 'an app, a time, a value.' },
  { from: bar(3) + 4, to: S.build.to - 4, tall: 'Then chain|what it does.', accent: 'what it does.' },
  { from: S.hub.from + beatF(1), to: S.hub.to - 4, tall: 'Steam opens.|Your setup follows.', accent: 'Your setup follows.' },
  { from: S.list.from + 4, to: S.list.to - 6, tall: 'It all runs on its own,|right on your PC.', accent: 'on its own,' },
];

// ---------------------------------------------------------------- the editor window

const WW = auto.width, WH = auto.height, BAR = 52;
const local = (x: number, y: number) => ({ fx: x - WW / 2, fy: y + BAR - (WH + BAR) / 2 });
const ROW = { x: 628, w: 606, h: 44 }; // an action row in THEN
const LIST = { x: 238, w: 284, top: 70, row: 57 }; // a row of the automation list

const Pointer: React.FC<{ x: number; y: number; press: number }> = ({ x, y, press }) => (
  <svg viewBox="0 0 24 24" style={{ position: 'absolute', left: x * U, top: y * U, width: 34 * U, height: 34 * U, transform: `scale(${1 - press * 0.14})`, transformOrigin: '0 0',
    filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.6))' }}>
    <path d="M3 2l7.2 18 2.5-7.4L20 10z" fill="#fff" stroke="#111" strokeWidth="1.3" strokeLinejoin="round" />
  </svg>
);

const lerp = (a: { x: number; y: number }, b: { x: number; y: number }, t: number) => ({ x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) });
function pointerAt(frame: number) {
  let from = { x: 760, y: 1000 }, at = S.build.from + 4;
  for (const c of CLICKS) {
    if (frame < c.at - 3) return lerp(from, c, ramp(frame, at, c.at - 3 - at, MOVE));
    from = c; at = c.at + 3;
  }
  return from;
}

function editorCam(frame: number): Cam {
  const nb = local(P.list.newBtn.x, P.list.newBtn.y);
  return camAt(frame, [
    { f: 0, cam: {} },
    { f: S.hook.to, cam: { s: 0.82, rx: -3, ry: -6, fx: 0, fy: 0, y: 1080 }, ease: IO },
    { f: CLICKS[0].at - 4, cam: { s: 1.3, rx: -2, ry: 4, fx: nb.fx + 260, fy: nb.fy - 160, y: 1120 }, ease: MOVE },
    { f: CLICKS[1].at - 4, cam: { s: 1.45, ry: -3, ...local(940, 330), y: 1060 }, ease: MOVE },
    { f: CLICKS[2].at - 2, cam: { s: 1.55, ry: -1, ...local(940, 470), y: 1080 }, ease: MOVE },
    { f: CLICKS[3].at - 4, cam: { s: 1.5, ry: 3, ...local(940, 880), y: 1080 }, ease: MOVE },
    { f: S.build.to, cam: { s: 1.6, ry: 5, ...local(930, 960) }, ease: IO },
  ], { s: 0.6, rx: -8, ry: -16, fx: 0, fy: 0, x: 540, y: 1160 });
}

function listCam(frame: number): Cam {
  return camAt(frame, [
    { f: S.list.from, cam: {} },
    { f: S.list.to, cam: { s: 1.9, ry: 6, ...local(LIST.x + LIST.w / 2 + 130, LIST.top + LIST.row * 3) }, ease: IO },
  ], { s: 1.6, rx: -3, ry: -4, ...local(LIST.x + LIST.w / 2 + 160, LIST.top + LIST.row * 2), x: 540, y: 1080 });
}

const Window: React.FC<{ shot: string; children?: React.ReactNode; rise?: number }> = ({ shot, children, rise = 0 }) => (
  <div style={{ position: 'absolute', left: (-WW / 2) * U, top: (-(WH + BAR) / 2 + rise * 140) * U, width: WW * U, height: (WH + BAR) * U, borderRadius: 14 * U, overflow: 'hidden',
    background: '#120d11', boxShadow: `0 ${40 * U}px ${90 * U}px rgba(0,0,0,.7), 0 0 0 ${U}px ${C.line}, 0 0 ${180 * U}px rgba(150,34,46,.5)` }}>
    <div style={{ position: 'absolute', left: 0, top: 0, right: 0, height: BAR * U, background: '#1a1418', borderBottom: `${U}px solid ${C.line}`, display: 'flex', alignItems: 'center', gap: 9 * U, paddingLeft: 20 * U }}>
      {[0, 1, 2].map((i) => <div key={i} style={{ width: 12 * U, height: 12 * U, borderRadius: '50%', background: C.raise }} />)}
      <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', fontFamily: FONT, fontSize: 16 * U, color: C.text2 }}>DashHub editor</div>
    </div>
    <Img src={staticFile(`textures/auto/${shot}.png`)} style={{ position: 'absolute', left: 0, top: BAR * U, width: WW * U, filter: 'brightness(1.25) contrast(1.04)' }} />
    <div style={{ position: 'absolute', left: 0, top: BAR * U }}>{children}</div>
  </div>
);

const Ring: React.FC<{ x: number; y: number; w: number; h: number; t: number }> = ({ x, y, w, h, t }) => (
  <div style={{ position: 'absolute', left: x * U, top: y * U, width: w * U, height: h * U, borderRadius: 10 * U, border: `${2 * U}px solid ${C.accentHi}`,
    boxShadow: `0 0 ${22 * U}px ${C.accentHi}, inset 0 0 ${16 * U}px rgba(229,113,117,.3)`, opacity: Math.sin(Math.PI * t), transform: `scale(${mix(1.05, 1, OUT(t))})` }} />
);

const Builder: React.FC<{ frame: number }> = ({ frame }) => {
  const enter = ramp(frame, 0, 18, OUT), leave = ramp(frame, S.build.to - 9, 9, IO);
  const ptr = pointerAt(frame);
  const press = Math.max(...CLICKS.map((c) => Math.min(ramp(frame, c.at - 2, 2, IO), 1 - ramp(frame, c.at, 5, IO))));
  const shown = Math.min(ramp(frame, S.build.from, 8, IO), 1 - ramp(frame, S.build.to - 14, 8, IO));
  return (
    <Stage cam={editorCam(frame)} style={{ opacity: Math.min(enter, 1 - leave), filter: leave > 0 ? `blur(${leave * 14}px)` : undefined }}>
      <Window shot={shotAt(frame)} rise={1 - enter}>
        {/* each new action lands with a lit edge */}
        {CLICKS.slice(3).map((c, i) => {
          const t = ramp(frame, c.at, 18, (n) => n);
          return t > 0 && t < 1 ? <Ring key={i} x={ROW.x} y={ROWS[i] - ROW.h / 2} w={ROW.w} h={ROW.h} t={t} /> : null;
        })}
        {CLICKS.map((c, i) => frame >= c.at && frame < c.at + 14 && (
          <div key={i} style={{ position: 'absolute', left: (c.x - 26) * U, top: (c.y - 26) * U, width: 52 * U, height: 52 * U, borderRadius: '50%',
            border: `${2 * U}px solid ${C.accentHi}`, opacity: 1 - ramp(frame, c.at, 14, OUT), transform: `scale(${0.4 + ramp(frame, c.at, 14, OUT) * 1.4})` }} />
        ))}
        {shown > 0 && <div style={{ opacity: shown }}><Pointer x={ptr.x} y={ptr.y} press={press} /></div>}
      </Window>
    </Stage>
  );
};

const List: React.FC<{ frame: number }> = ({ frame }) => {
  const enter = ramp(frame, S.list.from - 6, 14, OUT), leave = ramp(frame, S.list.to - 9, 9, IO);
  return (
    <Stage cam={listCam(frame)} style={{ opacity: Math.min(enter, 1 - leave), filter: leave > 0 ? `blur(${leave * 14}px)` : enter < 1 ? `blur(${(1 - enter) * 12}px)` : undefined }}>
      <Window shot="act3">
        {/* each automation fires in turn */}
        {[0, 1, 2, 3, 4].map((i) => {
          const t = ramp(frame, S.list.from + beatF(0.5) + i * beatF(0.5), 22, (n) => n);
          return t > 0 && t < 1 ? <Ring key={i} x={LIST.x - 2} y={LIST.top + i * LIST.row} w={LIST.w + 4} h={LIST.row - 2} t={t} /> : null;
        })}
      </Window>
    </Stage>
  );
};

// ---------------------------------------------------------------- the Hub: Steam opens, the page for games comes up

const PAGE = (n: string) => staticFile(`textures/page-${n}.png`);
const RAIL = 64;
const SWAP = S.hub.from + beatF(1.5);
const page: React.CSSProperties = { position: 'absolute', top: 0, width: SW, height: SH, maxWidth: 'none' };

const Screen: React.FC<{ frame: number }> = ({ frame }) => {
  const t = ramp(frame, SWAP, 12, MOVE), W = SW - RAIL;
  if (t <= 0) return <Img src={PAGE('home')} style={{ ...page, left: 0 }} />;
  return (
    <>
      <div style={{ position: 'absolute', left: 0, top: 0, width: RAIL, height: SH, overflow: 'hidden' }}>
        <Img src={PAGE('home')} style={{ ...page, left: 0 }} />
        <Img src={PAGE('gamepad')} style={{ ...page, left: 0, opacity: t }} />
      </div>
      <div style={{ position: 'absolute', left: RAIL, top: 0, width: W, height: SH, overflow: 'hidden' }}>
        <Img src={PAGE('home')} style={{ ...page, left: -RAIL - t * W }} />
        <Img src={PAGE('gamepad')} style={{ ...page, left: -RAIL + (1 - t) * W }} />
      </div>
    </>
  );
};

const Device: React.FC<{ frame: number }> = ({ frame }) => {
  const enter = ramp(frame, S.hub.from - 6, 16, OUT), leave = ramp(frame, S.hub.to - 9, 9, IO);
  const cam = camAt(frame, [
    { f: S.hub.from, cam: {} },
    { f: S.hub.to, cam: { s: 0.86, ry: 3, rx: -3 }, ease: IO },
  ], { s: 0.76, rx: -6, ry: -4, fx: 0, fy: 0, x: 540, y: 1100 });
  return (
    <Stage cam={cam} style={{ opacity: Math.min(enter, 1 - leave), filter: leave > 0 ? `blur(${leave * 16}px)` : enter < 1 ? `blur(${(1 - enter) * 12}px)` : undefined }}>
      <Hub lit={0.9}><Screen frame={frame} /></Hub>
    </Stage>
  );
};

const Pill: React.FC<{ frame: number; at: number; until: number; text: string }> = ({ frame, at, until, text }) => {
  const p = ramp(frame, at, 16, OUT), out = ramp(frame, until - 8, 8, IO);
  if (p <= 0 || out >= 1) return null;
  return (
    <div style={{ position: 'absolute', left: 0, right: 0, top: 610, display: 'grid', justifyItems: 'center', opacity: Math.min(p, 1 - out),
      transform: `translateY(${(1 - p) * 40 - out * 30}px) scale(${mix(0.92, 1, p)})`, filter: p < 1 ? `blur(${(1 - p) * 8}px)` : undefined }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 22, padding: '16px 34px 16px 16px', borderRadius: 999, background: 'rgba(26,25,31,.92)',
        border: `2px solid ${C.line}`, boxShadow: '0 20px 50px rgba(0,0,0,.55)', fontFamily: FONT, fontSize: 44, fontWeight: 500, color: C.text, letterSpacing: '-0.01em' }}>
        <div style={{ width: 76, height: 76, borderRadius: 22, background: C.accent, display: 'grid', placeItems: 'center' }}>
          <svg viewBox="0 0 24 24" width={42} height={42} fill="none" stroke={C.onAccent} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 11h4M8 9v4M15 12h.01M18 10h.01M17.3 5H6.7a4 4 0 0 0-4 3.6L2 15a3 3 0 0 0 5.5 1.8L9 15h6l1.5 1.8A3 3 0 0 0 22 15l-.7-6.4A4 4 0 0 0 17.3 5z" />
          </svg>
        </div>
        {text}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- captions and sound

const Captions: React.FC<{ frame: number }> = ({ frame }) => {
  const { width } = useVideoConfig();
  const line = LINES.find((c) => frame >= c.from - 2 && frame < c.to);
  const band = Math.min(ramp(frame, 0, 10, IO), 1 - ramp(frame, S.list.to - 9, 9, IO));
  return (
    <>
      {band > 0 && <AbsoluteFill style={{ opacity: band, background: 'linear-gradient(180deg, rgba(8,7,13,.95) 0%, rgba(8,7,13,.85) 22%, rgba(8,7,13,0) 31%)' }} />}
      {line && (
        <div style={{ position: 'absolute', left: 0, width, top: 240, display: 'grid', justifyItems: 'center' }}>
          <Words text={line.tall} accent={line.accent} frame={frame} from={line.from} to={line.to} size={line.tall.length > 40 ? 70 : 80} maxWidth={width - 120} />
        </div>
      )}
    </>
  );
};

// Fewer, softer cues than the launch films: the music is calm, the clicks carry the rhythm.
export const AUTO_SFX: Sfx[] = [
  cue('swish', 4, 0.3, 'the editor comes up'),
  ...CLICKS.map((c, i) => cue('mouse', c.at, 0.7, `click ${i + 1}`)),
  ...CLICKS.slice(3).map((c, i) => cue('relay', c.at + 2, 0.14, `action ${i + 1} lands`)),
  cue('whoosh', S.hub.from - 4, 0.16, 'to the Hub'),
  cue('swish', S.hub.from + beatF(0.75) + 2, 0.32, 'Steam opens'),
  cue('swish', SWAP + 2, 0.36, 'the Hub goes to Discord & games'),
  ...[0, 1, 2, 3, 4].map((i) => cue('ping', S.list.from + beatF(0.5) + i * beatF(0.5) + 3, 0.22 - i * 0.02, `automation ${i + 1} fires`)),
  cue('thud', S.lockup.from + 8, 0.28, 'logo lands'),
  cue('ping', S.lockup.from + 66, 0.4, 'rule under the tagline'),
];

// ---------------------------------------------------------------- the film

export const AutomateFilm: React.FC<{ bgm: boolean }> = ({ bgm }) => {
  const frame = useCurrentFrame();
  const [font] = useState(() => delayRender('font'));
  useEffect(() => {
    const face = new FontFace('Google Sans Flex', `url(${staticFile('fonts/GoogleSansFlex.woff2')}) format('woff2')`, { weight: '400 700' });
    face.load().then((loaded) => document.fonts.add(loaded), () => undefined).then(() => continueRender(font));
  }, [font]);
  const fadeOut = ramp(frame, AUTO_TOTAL - 18, 18, IO);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ opacity: 1 - fadeOut }}>
        <Room frame={frame} warmth={mix(0.7, 1, ramp(frame, 0, 60, IO))} />
        {frame < S.build.to && <Builder frame={frame} />}
        {frame >= S.hub.from - 6 && frame < S.hub.to && <Device frame={frame} />}
        <Pill frame={frame} at={S.hub.from + beatF(0.75)} until={S.hub.to - 4} text="Steam opens" />
        {frame >= S.list.from - 6 && frame < S.list.to && <List frame={frame} />}
        {frame >= S.lockup.from - 8 && <Lockup frame={frame} portrait text={{ from: S.lockup.from, line: 'Your PC, on autopilot.', tall: 'Your PC,|on autopilot.', accent: 'on autopilot.',
          sub: 'Free · Windows and Linux', subTall: 'Free · Windows and Linux' }} />}
        <Vignette />
        <Captions frame={frame} />
        <Grain frame={frame} />
      </AbsoluteFill>
      {bgm && <Audio src={staticFile('audio/curiosity.wav')} volume={(f) => 0.7 * interpolate(f, [AUTO_TOTAL - 50, AUTO_TOTAL - 2], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />}
      {AUTO_SFX.map((s, i) => (
        <Sequence key={i} from={sfxFrom(s)} durationInFrames={s.frames} layout="none">
          <Audio src={staticFile(`audio/sfx/${s.src}`)} volume={s.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
