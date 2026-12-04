import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, Img, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import layout from '../public/textures/layout.json';
import journey from '../public/textures/journey.json';
import editorTake from '../public/textures/editor.json';
import { Cam, Hub, Key, SH, SW, Stage, U, camAt } from './Hub';
import { Grain, Logo, Room, Touch, Vignette, Words } from './parts';
import { C, FONT, IO, LAND, MOVE, OUT, mix, ramp } from './theme';
import { BOOT, CAPTIONS, EDITOR_TAKE, JOURNEY, SHOTS, TOTAL, bar, beatF } from './timeline';
import { SFX, sfxFrom } from './sound';

const pad = (n: number) => String(n).padStart(4, '0');
const fill: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: SW, height: SH };

// ---------------------------------------------------------------- what the Hub's screen shows

// Shot card wall-reveal-moves, bento light-up: tiles appear in place, one comet per tile, no travel.
const TILES = [...layout.pages.home].sort((a, b) => a.x + a.y * 0.6 - (b.x + b.y * 0.6));
const BENTO = { from: SHOTS.hero.from + 10, every: 8 };
const Bento: React.FC<{ frame: number }> = ({ frame }) => (
  <>
    <Img src={staticFile('textures/backplate.png')} style={{ ...fill, opacity: ramp(frame, SHOTS.hero.from - 4, 14, IO) }} />
    {TILES.map((t, i) => {
      const at = BENTO.from + i * BENTO.every;
      const stroke = ramp(frame, at, 9, IO);
      const p = ramp(frame, at + 6, 9, LAND);
      const cool = ramp(frame, at + 14, 16, IO);
      const round = 2 * (t.w + t.h) - 8 * 16 + 2 * Math.PI * 16;
      return (
        <React.Fragment key={t.id}>
          <div style={{ position: 'absolute', left: t.x, top: t.y, width: t.w, height: t.h, borderRadius: 16, overflow: 'hidden',
            opacity: mix(0.14, 1, Math.min(1, p)) * ramp(frame, SHOTS.hero.from, 10, IO), transform: `translateY(${(1 - p) * 14}px)` }}>
            <Img src={staticFile('textures/page-home.png')} style={{ position: 'absolute', left: -t.x, top: -t.y, width: SW, height: SH, maxWidth: 'none' }} />
          </div>
          {stroke > 0 && cool < 1 && (
            <svg style={{ position: 'absolute', left: t.x - 2, top: t.y - 2, overflow: 'visible' }} width={t.w + 4} height={t.h + 4}>
              <rect x={2} y={2} width={t.w} height={t.h} rx={16} fill="none" stroke={C.accentHi} strokeWidth={1.2} opacity={stroke * (1 - cool) * 0.7}
                strokeDasharray={`${stroke * round} ${round}`} />
              {stroke < 1 && <rect x={2} y={2} width={t.w} height={t.h} rx={16} fill="none" stroke="#ffd9d6" strokeWidth={2.4} strokeLinecap="round"
                strokeDasharray={`${round * 0.2} ${round}`} strokeDashoffset={-stroke * round * 0.8} style={{ filter: `drop-shadow(0 0 5px ${C.accentHi})` }} />}
            </svg>
          )}
        </React.Fragment>
      );
    })}
  </>
);

const FADERS = [{ x: 255, from: 0.72, to: 0.34, a: bar(6, 1.5), b: bar(6, 3.5) }, { x: 610, from: 0.55, to: 0.92, a: bar(7, 0.5), b: bar(7, 2.5) }];
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** The finger, from the events the capture recorded (public/textures/journey.json). `j` is the take's frame. */
const Fingers: React.FC<{ j: number }> = ({ j }) => (
  <>
    {journey.events.filter((e) => e.kind === 'swipe').map((e) => {
      const t = ramp(j, e.frame - 7, 11, IO);
      const seen = Math.min(ramp(j, e.frame - 9, 4, IO), 1 - ramp(j, e.frame + 2, 5, IO));
      return seen > 0 ? <Touch key={e.frame} x={mix(790, 430, t)} y={330} opacity={seen} /> : null;
    })}
    {journey.events.filter((e) => e.kind === 'tap').map((e) => {
      const seen = Math.min(ramp(j, e.frame - 12, 6, IO), 1 - ramp(j, e.frame + 2, 5, IO));
      const press = Math.min(ramp(j, e.frame - 3, 3, IO), 1 - ramp(j, e.frame + 1, 5, IO));
      return seen > 0 ? <Touch key={e.frame} x={e.x} y={mix(e.y + 26, e.y, ramp(j, e.frame - 12, 9, OUT))} opacity={seen} press={press} ring={ramp(j, e.frame, 8, OUT)} /> : null;
    })}
    {FADERS.map((m) => {
      const seen = Math.min(ramp(j, m.a - 8, 6, IO), 1 - ramp(j, m.b + 3, 7, IO));
      const vol = mix(m.from, m.to, smooth((j - m.a) / (m.b - m.a)));
      return seen > 0 ? <Touch key={m.x} x={m.x} y={12 + 576 * (1 - vol)} opacity={seen} press={seen} /> : null;
    })}
  </>
);

const POPS = [bar(4, 2), bar(5, 2)]; // take frames: the first with the request, the first without it
const Screen: React.FC<{ frame: number }> = ({ frame }) => {
  if (frame < BOOT) return null;
  if (frame < SHOTS.hero.from + 12) {
    const leave = ramp(frame, SHOTS.hero.from - 6, 14, IO);
    return (
      <>
        <div style={{ ...fill, background: C.ground }} />
        {frame >= SHOTS.hero.from - 6 && <Bento frame={frame} />}
        <div style={{ ...fill, display: 'grid', placeItems: 'center', opacity: 1 - leave, transform: `scale(${1 - leave * 0.25})` }}>
          <Logo size={210} ms={((frame - BOOT) / 30) * 1000} />
        </div>
      </>
    );
  }
  if (frame < JOURNEY.from) return <Bento frame={frame} />;
  const j = Math.min(JOURNEY.frames - 1, frame - JOURNEY.from);
  // The Hub draws the permission banner and removes it in a single frame. Cut that hard it reads as a glitch on film,
  // so each of the two changes is a five-frame dissolve from the frame before it.
  const pop = POPS.find((at) => j >= at && j < at + 5);
  return (
    <>
      <Img src={staticFile(`textures/journey/${pad(pop === undefined ? j : pop - 1)}.jpg`)} style={fill} />
      {pop !== undefined && <Img src={staticFile(`textures/journey/${pad(j)}.jpg`)} style={{ ...fill, opacity: (j - pop + 1) / 6 }} />}
      <Fingers j={j} />
    </>
  );
};

// ---------------------------------------------------------------- the camera, one continuous move from wake to mixer

const focus = (x: number, y: number) => ({ fx: x - SW / 2, fy: y - SH / 2 });
function camera(portrait: boolean): { start: Cam; keys: Key[] } {
  const { wake, hero, pages, lyrics, agents, mixer } = SHOTS;
  if (!portrait) {
    return {
      start: { s: 0.66, rx: -7, ry: -27, fx: 0, fy: 30, x: 960, y: 470 },
      keys: [
        { f: wake.from, cam: {} },
        { f: hero.from, cam: { s: 0.78, ry: -15, rx: -6 }, ease: IO },
        { f: pages.from, cam: { s: 0.86, ry: 9, rx: -4, y: 430 } },
        { f: pages.from + beatF(1), cam: { s: 1.2, ry: 0, rx: 0, fy: 0, y: 478 }, ease: OUT },
        { f: lyrics.from, cam: { s: 1.23, ry: -2.5 } },
        { f: lyrics.from + beatF(2), cam: { s: 1.96, rx: -1.5, ry: -7, ...focus(758, 196), y: 470 }, ease: MOVE },
        { f: agents.from, cam: { s: 2.06, ry: -5 } },
        { f: agents.from + beatF(1), cam: { s: 1.2, rx: 0, ry: 0, ...focus(512, 300), y: 478 }, ease: MOVE },
        { f: agents.from + beatF(2), cam: { s: 1.22 } },
        { f: agents.from + beatF(4), cam: { s: 1.66, ry: 4, rx: -1, ...focus(560, 210), y: 450 }, ease: MOVE },
        { f: mixer.from, cam: { s: 1.72, ry: 2.5 } },
        { f: mixer.from + beatF(1), cam: { s: 1.42, ry: 13, rx: -4, ...focus(420, 300), y: 470 }, ease: MOVE },
        { f: mixer.to, cam: { s: 1.5, ry: 17 } },
      ],
    };
  }
  return {
    start: { s: 0.6, rx: -7, ry: -27, fx: 0, fy: 30, x: 540, y: 1040 },
    keys: [
      { f: wake.from, cam: {} },
      { f: hero.from, cam: { s: 0.72, ry: -15, rx: -6 }, ease: IO },
      { f: pages.from, cam: { s: 0.82, ry: 9, rx: -4, fy: 0, y: 1010 } },
      { f: pages.from + beatF(1), cam: { s: 0.9, ry: 0, rx: 0, fy: 0, y: 1000 }, ease: OUT },
      { f: lyrics.from, cam: { s: 0.92, ry: -2.5 } },
      { f: lyrics.from + beatF(2), cam: { s: 1.82, rx: -1.5, ry: -6, ...focus(758, 196), y: 990 }, ease: MOVE },
      { f: agents.from, cam: { s: 1.9, ry: -4 } },
      { f: agents.from + beatF(1), cam: { s: 0.9, rx: 0, ry: 0, ...focus(512, 300), y: 1000 }, ease: MOVE },
      { f: agents.from + beatF(2), cam: { s: 0.92 } },
      { f: agents.from + beatF(4), cam: { s: 2.0, ry: 3, rx: -1, ...focus(800, 130), y: 960 }, ease: MOVE },
      { f: mixer.from, cam: { s: 2.08, ry: 2 } },
      { f: mixer.from + beatF(1), cam: { s: 1.5, ry: 6, rx: -3, ...focus(302, 300), y: 1010 }, ease: MOVE },
      { f: mixer.to, cam: { s: 1.52, ry: 8 } },
    ],
  };
}

// ---------------------------------------------------------------- shots

const Device: React.FC<{ frame: number; portrait: boolean }> = ({ frame, portrait }) => {
  const { start, keys } = camera(portrait);
  const cam = camAt(frame, keys, start);
  const lit = frame < BOOT ? 0 : mix(0.3, 1, ramp(frame, BENTO.from, 70, IO)) * ramp(frame, BOOT, 26, IO);
  const leave = ramp(frame, SHOTS.mixer.to - 9, 9, IO);
  return (
    <Stage cam={cam} style={{ opacity: 1 - leave, filter: leave > 0 ? `blur(${leave * 16}px)` : undefined }}>
      <Hub lit={lit}><Screen frame={frame} /></Hub>
    </Stage>
  );
};

/** The two-part opening line, and the captions of the feature shots. */
const Titles: React.FC<{ frame: number; portrait: boolean }> = ({ frame, portrait }) => {
  const { width, height } = useVideoConfig();
  const line = CAPTIONS.find((c) => frame >= c.from - 2 && frame < c.to);
  const size = portrait ? 80 : 62;
  const open = frame < SHOTS.pages.from + 8;
  return (
    <>
      {!open && (frame < SHOTS.mixer.to || (frame >= SHOTS.editor.from && frame < SHOTS.editor.to)) && (
        <AbsoluteFill style={{ background: portrait
          ? 'linear-gradient(180deg, rgba(8,7,13,.96) 0%, rgba(8,7,13,.88) 25%, rgba(8,7,13,0) 38%)'
          : 'linear-gradient(0deg, rgba(8,7,13,.99) 0%, rgba(8,7,13,.95) 15%, rgba(8,7,13,.6) 24%, rgba(8,7,13,0) 34%)', opacity: frame < SHOTS.mixer.to ? ramp(frame, SHOTS.pages.from + 4, 12, IO) : Math.min(ramp(frame, SHOTS.editor.from + 6, 12, IO), 1 - ramp(frame, SHOTS.editor.to - 9, 9, IO)) }} />
      )}
      {open && (
        <div style={{ position: 'absolute', left: 0, width, top: portrait ? 270 : 838, display: 'grid', justifyItems: 'center', rowGap: portrait ? 14 : 6 }}>
          <Words text="The screen on your desk" frame={frame} from={BOOT + beatF(2)} to={SHOTS.pages.from + 8} size={portrait ? 84 : 70} color={C.text2} maxWidth={width - 120} />
          <Words text={portrait ? 'is now a control deck|for your PC.' : 'is now a control deck for your PC.'} accent="control deck" frame={frame} from={SHOTS.hero.from + beatF(2)}
            to={SHOTS.pages.from + 8} size={portrait ? 84 : 70} maxWidth={width - 120} />
        </div>
      )}
      {line && (
        <div style={{ position: 'absolute', left: 0, width, ...(portrait ? { top: 250 } : { top: height - 172 }), display: 'grid', justifyItems: 'center' }}>
          <Words text={portrait ? line.tall : line.text} accent={line.accent} frame={frame} from={line.from} to={line.to} size={size} maxWidth={width - (portrait ? 140 : 200)} />
        </div>
      )}
    </>
  );
};

// Shot card paper-title-card, in DashHub's night palette: words pressed in, one accent word, a short rule.
const Card: React.FC<{ frame: number; portrait: boolean }> = ({ frame, portrait }) => {
  const f = frame - SHOTS.card.from;
  const words = ['Every', 'page', 'is', 'yours.'];
  const out = ramp(frame, SHOTS.card.to - 7, 7, IO);
  return (
    <AbsoluteFill style={{ display: 'grid', placeItems: 'center', opacity: 1 - out }}>
      <div style={{ display: 'grid', justifyItems: 'center', rowGap: 26 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', columnGap: '0.26em', maxWidth: portrait ? 800 : 1700,
          fontFamily: FONT, fontSize: portrait ? 150 : 148, fontWeight: 500, letterSpacing: '-0.03em', lineHeight: 1.05, color: C.text }}>
          {words.map((w, i) => {
            const p = ramp(f, 3 + i * 4, 10, OUT);
            return <span key={w} style={{ display: 'inline-block', opacity: p, color: i === 3 ? C.accentHi : undefined,
              transform: `scale(${mix(1.28, 1, p)})`, filter: p < 1 ? `blur(${(1 - p) * 8}px)` : undefined }}>{w}</span>;
          })}
        </div>
        <div style={{ width: 200, height: 6, borderRadius: 3, background: C.accentHi, transform: `scaleX(${ramp(f, 17, 16, OUT)})` }} />
      </div>
    </AbsoluteFill>
  );
};

// The real editor (a frame-exact take of adding a widget), as a window in space with the PC's pointer.
const Editor: React.FC<{ frame: number; portrait: boolean }> = ({ frame, portrait }) => {
  const f = frame - EDITOR_TAKE.from;
  const [open, add] = editorTake.events;
  const W = editorTake.width, H = editorTake.height;
  const enter = ramp(frame, SHOTS.editor.from - 2, 16, OUT);
  const leave = ramp(frame, SHOTS.editor.to - 9, 9, IO);
  // 16:9 keeps the whole window in frame. 9:16 crops on purpose to the library and the preview: the cut falls in the gutter before the inspector.
  const start: Cam = portrait ? { s: 0.88, rx: -4, ry: -5, fx: -205, fy: 0, x: 540, y: 1010 } : { s: 0.95, rx: -4, ry: -7, fx: 0, fy: 0, x: 960, y: 452 };
  const keys: Key[] = portrait
    ? [{ f: 0, cam: {} }, { f: add.frame, cam: { s: 0.9, ry: -2 }, ease: IO }, { f: add.frame + 30, cam: { s: 0.94, ry: 1.5, rx: -2 }, ease: MOVE }, { f: 90, cam: { s: 0.96, ry: 2.5 } }]
    : [{ f: 0, cam: {} }, { f: add.frame, cam: { s: 1.0, ry: -3 }, ease: IO }, { f: add.frame + 30, cam: { s: 1.1, ry: 2, rx: -2, fy: -20 }, ease: MOVE }, { f: 90, cam: { s: 1.13, ry: 3.5 } }];
  const cam = camAt(f, keys, start);
  // pointer path: rest, the "Now playing" category, the Player tile, away
  const p1 = ramp(f, -beatF(1.5), open.frame - 1 + beatF(1.5), MOVE), p2 = ramp(f, open.frame + 3, add.frame - open.frame - 5, MOVE), p3 = ramp(f, add.frame + 5, 22, MOVE);
  const px = mix(mix(mix(560, open.x, p1), add.x, p2), add.x + 150, p3), py = mix(mix(mix(650, open.y, p1), add.y, p2), add.y + 190, p3);
  const click = Math.max(...editorTake.events.map((e) => Math.min(ramp(f, e.frame - 2, 2, IO), 1 - ramp(f, e.frame, 5, IO))));
  return (
    <Stage cam={cam} style={{ opacity: Math.min(enter, 1 - leave), filter: leave > 0 ? `blur(${leave * 14}px)` : undefined }}>
      <div style={{ position: 'absolute', left: (-W / 2) * U, top: (-H / 2 + (1 - enter) * 120) * U, width: W * U, height: H * U, borderRadius: 14 * U, overflow: 'hidden',
        boxShadow: `0 ${40 * U}px ${90 * U}px rgba(0,0,0,.7), 0 0 0 ${1 * U}px ${C.line}, 0 0 ${120 * U}px rgba(107,26,34,.35)` }}>
        <Img src={staticFile(`textures/editor/${pad(Math.max(0, Math.min(EDITOR_TAKE.frames - 1, f)))}.jpg`)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', filter: 'brightness(1.32) contrast(1.04)' }} />
        <svg viewBox="0 0 24 24" style={{ position: 'absolute', left: px * U, top: py * U, width: 58 * U, height: 58 * U, transform: `scale(${1 - click * 0.14})`, transformOrigin: '0 0',
          filter: 'drop-shadow(0 3px 5px rgba(0,0,0,.6))' }}>
          <path d="M3 2l7.2 18 2.5-7.4L20 10z" fill="#fff" stroke="#111" strokeWidth="1.3" strokeLinejoin="round" />
        </svg>
      </div>
    </Stage>
  );
};

// Shot card pill-slot-cycle: the stem never moves, one pill rolls through the slot, a plain phrase closes the sentence.
const PILLS = ['Spotify', 'Discord', 'SteelSeries Sonar', 'Claude Code'];
const Works: React.FC<{ frame: number; portrait: boolean }> = ({ frame, portrait }) => {
  const f = frame - SHOTS.works.from;
  const step = beatF(1.5), first = beatF(1), close = first + PILLS.length * step;
  const size = portrait ? 88 : 92;
  const centre = portrait ? 0 : -44 * ramp(f, first + PILLS.length * step + 14, 26, IO); // the finished sentence eases to the middle
  const leave = ramp(frame, SHOTS.works.to - 8, 8, IO);
  const slot = (i: number, node: React.ReactNode, last = false) => {
    const at = first + i * step;
    const inP = last ? ramp(f, at, 14, LAND) : ramp(f, at, 8, OUT);
    const outP = last ? 0 : ramp(f, at + step, 7, (t) => t * t * t);
    if (f < at || outP >= 1) return null;
    return (
      <div key={i} style={{ position: 'absolute', left: portrait ? '50%' : 0, top: 0, whiteSpace: 'nowrap', opacity: Math.min(1, inP * 1.6) * (1 - outP),
        transform: `${portrait ? 'translateX(-50%) ' : ''}translateY(${(1 - inP) * (last ? 90 : 120) - outP * 130}px) rotateX(${(1 - Math.min(1, inP)) * -38 + outP * 34}deg)`,
        filter: inP < 1 || outP > 0 ? `blur(${Math.max((1 - Math.min(1, inP)) * 12, outP * 10)}px)` : undefined }}>{node}</div>
    );
  };
  const pill = (label: string) => (
    <span style={{ display: 'inline-block', padding: '0.1em 0.42em 0.14em', borderRadius: '0.36em', background: C.accent, color: C.onAccent, boxShadow: `inset 0 1px 0 rgba(255,255,255,.14), 0 14px 40px rgba(107,26,34,.5)` }}>{label}</span>
  );
  return (
    <AbsoluteFill style={{ opacity: 1 - leave, fontFamily: FONT, fontSize: size, fontWeight: 500, letterSpacing: '-0.025em', color: C.text }}>
      <div style={{ position: 'absolute', inset: 0, transform: `translateX(${centre}px)` }}>
      <div style={portrait ? { position: 'absolute', left: 0, right: 0, top: 760, textAlign: 'center' } : { position: 'absolute', left: 330, top: 478 }}>
        <span style={{ display: 'inline-block', opacity: ramp(f, 0, 12, OUT), transform: `translateY(${(1 - ramp(f, 0, 12, OUT)) * 40}px)`, color: C.text2 }}>Works with</span>
      </div>
      <div style={portrait ? { position: 'absolute', left: 0, right: 0, top: 900, height: 160, perspective: 900 } : { position: 'absolute', left: 330 + size * 5.25, top: 478, width: 1000, height: 160, perspective: 900 }}>
        {PILLS.map((label, i) => slot(i, pill(label)))}
        {slot(PILLS.length, <span style={{ marginLeft: portrait ? 0 : '-0.12em' }}>what you already use.</span>, true)}
      </div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: portrait ? 1090 : 660, textAlign: 'center', lineHeight: 1.35, fontSize: portrait ? 38 : 36, color: C.text2, letterSpacing: '-0.01em',
        opacity: ramp(f, close + 12, 14, OUT) }}>
        {portrait ? <>Also Windows volume, Codex, Copilot,<br />Gemini CLI, weather, batteries and notifications.</> : 'Also Windows volume, Codex, Copilot, Gemini CLI, weather, batteries and notifications.'}
      </div>
    </AbsoluteFill>
  );
};

// Shot card outro-group-photo-launch: every page shown in the film flies back around the Hub, then gives way to the name.
const CARDS = ['home', 'gamepad', 'music', 'terminal', 'sliders', 'monitor'];
const Finale: React.FC<{ frame: number; portrait: boolean }> = ({ frame, portrait }) => {
  const { width, height } = useVideoConfig();
  const f = frame - SHOTS.group.from;
  const g = frame - SHOTS.lockup.from;
  const back = ramp(frame, SHOTS.lockup.from - 4, 14, IO); // everyone steps back for the name
  const crane = ramp(f, 0, 40, OUT);
  const push = ramp(f, 30, SHOTS.lockup.from - SHOTS.group.from - 30, IO);
  const slots = portrait
    ? [[240, 385, -2.5], [840, 385, 2], [540, 600, 1.5], [240, 1445, 2], [840, 1445, -2], [540, 1660, -1.5]]
    : [[330, 235, -2.5], [1590, 250, 2], [245, 545, 2], [1680, 560, -2], [370, 850, 1.5], [1560, 860, -1.5]];
  const cw = portrait ? 390 : 430, ch = cw * (SH / SW);
  const cx = width / 2, cy = portrait ? 1000 : 520;
  const cam: Cam = { s: mix(portrait ? 0.9 : 0.8, portrait ? 0.74 : 0.66, crane) + push * 0.02, rx: mix(-9, -2, crane), ry: mix(-10, 0, crane), fx: 0, fy: 0, x: cx, y: cy };
  const ms = (g / 30) * 1000;
  const name = 'DashHub';
  const logo = portrait ? 250 : 236;
  return (
    <>
      <AbsoluteFill style={{ opacity: mix(1, 0.2, back), filter: back > 0 ? `blur(${back * 16}px) saturate(${1 - back * 0.3})` : undefined }}>
        <Stage cam={cam} style={{ opacity: ramp(f, 0, 10, IO) * (1 - back) }}>
          <Hub lit={1}><Img src={staticFile('textures/page-home.png')} style={fill} /></Hub>
        </Stage>
        <AbsoluteFill style={{ perspective: 1400, transform: `scale(${mix(1.06, 1, crane) + push * 0.03})` }}>
          {CARDS.map((id, i) => {
            const at = 5 + i * 4;
            const p = ramp(f, at, 13, LAND);
            if (f < at) return null;
            const [x, y, rot] = slots[i];
            const dx = (x - cx) * 1.3, dy = (y - cy) * 1.5;
            const speed = Math.hypot(dx, dy) * Math.abs(ramp(f + 1, at, 13, LAND) - p);
            const settle = Math.sin(Math.PI * ramp(f, at + 10, 7, IO)) * 0.015;
            return (
              <div key={id} style={{ position: 'absolute', left: x - cw / 2 + dx * (1 - p), top: y - ch / 2 + dy * (1 - p), width: cw, height: ch, borderRadius: 16, overflow: 'hidden',
                opacity: Math.min(1, p * 3), transform: `rotate(${rot * (2 - Math.min(1, p))}deg) scale(${mix(1.12, 1, Math.min(1, p)) - settle})`,
                filter: speed > 2 ? `blur(${Math.min(18, speed * 0.3)}px)` : undefined,
                boxShadow: `0 ${mix(50, 18, Math.min(1, p))}px ${mix(90, 40, Math.min(1, p))}px rgba(0,0,0,.6), 0 0 0 1px ${C.line}` }}>
                <Img src={staticFile(`textures/card-${id}.jpg`)} style={{ width: '100%', height: '100%' }} />
              </div>
            );
          })}
        </AbsoluteFill>
      </AbsoluteFill>
      {g >= 0 && (
        <AbsoluteFill style={{ display: 'grid', placeItems: 'center', fontFamily: FONT }}>
          <div style={{ position: 'absolute', width: portrait ? 900 : 1300, height: portrait ? 900 : 760, borderRadius: '50%', opacity: interpolate(g, [0, 10, 22], [0, 0.55, 0.3], { extrapolateRight: 'clamp' }),
            background: `radial-gradient(closest-side, rgba(213,43,62,.5), rgba(107,26,34,.22) 55%, rgba(8,7,13,0))` }} />
          <div style={{ display: 'grid', justifyItems: 'center', rowGap: portrait ? 44 : 30, transform: `translateY(${portrait ? -40 : -10}px) scale(${1 + ramp(g, 30, 160, IO) * 0.025})` }}>
            <div style={{ display: 'flex', flexDirection: portrait ? 'column' : 'row', alignItems: 'center', gap: portrait ? 36 : 44 }}>
              <Logo size={logo} ms={ms} />
              <div style={{ display: 'flex', fontSize: portrait ? 190 : 208, fontWeight: 600, letterSpacing: '-0.035em', lineHeight: 1, color: '#f1ebe8' }}>
                {[...name].map((ch2, i) => {
                  const p = ramp(g, 16 + i * 1.8, 10, OUT);
                  return <span key={i} style={{ display: 'inline-block', opacity: p, transform: `translateY(${(1 - p) * 0.2}em) scale(${mix(1.16, 1, p)})`, filter: p < 1 ? `blur(${(1 - p) * 9}px)` : undefined }}>{ch2}</span>;
                })}
              </div>
            </div>
            <Words text={portrait ? 'Everything on your PC,|one tap away.' : 'Everything on your PC, one tap away.'} accent="one tap away." frame={g} from={beatF(4)} size={portrait ? 68 : 66} maxWidth={portrait ? 900 : 1600} />
            <div style={{ height: 3, width: 240, borderRadius: 2, background: C.accentHi, transform: `scaleX(${ramp(g, beatF(5.5), 14, OUT)})`, marginTop: portrait ? 6 : 2 }} />
            <div style={{ display: 'grid', justifyItems: 'center', rowGap: 14, opacity: ramp(g, beatF(6), 16, OUT), transform: `translateY(${(1 - ramp(g, beatF(6), 16, OUT)) * 16}px)` }}>
              <div style={{ fontSize: portrait ? 48 : 46, fontWeight: 500, color: C.text, letterSpacing: '-0.01em' }}>github.com/alexistb2904/DashHub</div>
              <div style={{ fontSize: portrait ? 38 : 36, color: C.text2, textAlign: 'center', lineHeight: 1.3 }}>{portrait ? <>Windows and Linux · no account<br />stays on your network</> : 'Windows and Linux · no account · stays on your network'}</div>
            </div>
          </div>
        </AbsoluteFill>
      )}
    </>
  );
};

// ---------------------------------------------------------------- the film

export type FilmProps = { bgm: boolean };

export const Film: React.FC<FilmProps> = ({ bgm }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const portrait = height > width;
  // Google Sans Flex (SIL OFL) is the open sibling of the Google Sans a Nest Hub draws DashHub with.
  const [font] = useState(() => delayRender('font'));
  useEffect(() => {
    const face = new FontFace('Google Sans Flex', `url(${staticFile('fonts/GoogleSansFlex.woff2')}) format('woff2')`, { weight: '400 700' });
    face.load().then((loaded) => document.fonts.add(loaded), () => undefined).then(() => continueRender(font));
  }, [font]);
  const fadeOut = ramp(frame, TOTAL - 16, 16, IO);
  const between = frame >= SHOTS.mixer.to - 9 && frame < SHOTS.group.from;
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ opacity: 1 - fadeOut }}>
        <Room frame={frame} warmth={mix(0.4, 1, ramp(frame, BOOT, 60, IO))} dust={between ? 0.5 : 1} />
        {frame < SHOTS.mixer.to && <Device frame={frame} portrait={portrait} />}
        {frame >= SHOTS.card.from && frame < SHOTS.card.to && <Card frame={frame} portrait={portrait} />}
        {frame >= SHOTS.editor.from - 2 && frame < SHOTS.editor.to && <Editor frame={frame} portrait={portrait} />}
        {frame >= SHOTS.works.from && frame < SHOTS.works.to && <Works frame={frame} portrait={portrait} />}
        {frame >= SHOTS.group.from && <Finale frame={frame} portrait={portrait} />}
        <Vignette />
        <Titles frame={frame} portrait={portrait} />
        <Grain frame={frame} />
      </AbsoluteFill>
      {bgm && <Audio src={staticFile('audio/bgm.wav')} volume={(f) => 0.55 * interpolate(f, [bar(21), TOTAL - 2], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />}
      {SFX.map((s, i) => (
        <Sequence key={i} from={sfxFrom(s)} durationInFrames={s.frames} layout="none">
          <Audio src={staticFile(`audio/sfx/${s.src}`)} volume={s.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
