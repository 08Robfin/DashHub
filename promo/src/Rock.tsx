import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, Img, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import lyricsTake from '../public/textures/rock/lyrics.json';
import B from './rockBeats.json';
import { Grain, Logo } from './parts';
import { C, FONT, IO, OUT, ramp } from './theme';
import { Sfx, cue, sfxFrom } from './sound';

// "You Rock My World" film. Every cut, spotlight and title lands on a kick: rockBeats.json holds the frame of each beat
// of public/audio/rock.wav (analysis/rock_beats.py), which starts on the pickup into song bar 17. One bar is 4 beats, 2.53 s.
// Beats are counted from song bar 16, so beat 4 is the first downbeat and beat 36 the chorus.

export const ROCK_TOTAL = B[B.length - 1];
const b = (n: number) => B[n - 4];
const pad = (n: number) => String(n).padStart(4, '0');
const T = (p: string) => staticFile(`textures/${p}`);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const lerp = (a: number, c: number, t: number) => a + (c - a) * t;

type Rect = { x: number; y: number; w: number; h: number };
const r = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
type Src = { w: number; h: number; img: (f: number) => string };
type Framing = { at: number; r: Rect; p?: Rect; ease?: number };
type Spot = { at: number; r: Rect; p?: Rect | null };
type Shot = { at: number; to: number; word: string; sub: string; url?: string; src: Src; frames: Framing[]; spots?: Spot[] };

// ---------------------------------------------------------------- sources

const page = (file: string): Src => ({ w: 1024, h: 600, img: () => T(file) });
const agentTake = (f: number) => Math.round(interpolate(f, [b(12), (b(12) + b(13)) / 2, b(14) - 1, b(14), b(16)], [108, 117, 157, 161, 169], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' }));
const AGENTS: Src = { w: 1024, h: 600, img: (f) => T(`approvals/${pad(agentTake(f))}.jpg`) };
const lyricFrame = (f: number) => clamp(f - lyricsTake.from, 0, lyricsTake.frames - 1);
const MUSIC: Src = { w: 1024, h: 600, img: (f) => T(`rock/lyrics/${pad(lyricFrame(f))}.jpg`) };
const AUTO: Src = { w: 1280, h: 1300, img: (f) => T(`auto/${f < b(29) ? 'cond' : f < b(30) ? 'act1' : f < b(31) ? 'act2' : 'act3'}.png`) };
const STORE: Src = { w: 1600, h: 2640, img: () => T('rock/store-scroll.png') };
const PROFILES: Src = { w: 1600, h: 1478, img: () => T('rock/store-profiles.png') };
const HOME = page('page-home.png');

const tileOf = (type: string) => { const t = lyricsTake.tiles.find((x) => x.type === type)!; return r(t.x, t.y, t.w, t.h); };
const LY = tileOf('media.lyrics'), PLAYER = tileOf('media.player');
const WIDE = r(0, 0, 1024, 600), LEFT = r(50, 0, 507, 600), RIGHT = r(517, 0, 507, 600);
const ROW = (y: number) => r(628, y - 22, 606, 44);
const CARD = (col: number, row: number) => r([139, 472, 808, 1141][col], [685, 1013, 1341, 1667, 1995, 2320][row], 315, 301);
const PROFILE = (i: number) => { const c = [[140, 346], [474, 346], [808, 346], [1142, 346], [140, 671], [474, 671]][i]; return r(c[0], c[1], 318, 309); };

// ---------------------------------------------------------------- the shots, in beats

// One feature a bar: the page on the downbeat, a tile lit on beats 2 and 3, a cut in close on beat 4 (the hardest kick).
const SHOTS: Shot[] = [
  { at: 8, to: 12, word: 'Dashboard', sub: 'Your apps, sound and calls as big buttons.', src: HOME,
    frames: [{ at: 8, r: WIDE, p: LEFT }, { at: 11, r: r(428, 12, 584, 284) }],
    spots: [{ at: 9, r: r(72, 12, 348, 167) }, { at: 10, r: r(72, 187, 348, 109) }] },
  { at: 12, to: 16, word: 'AI agents', sub: 'Allow Claude Code from your desk.', src: AGENTS,
    frames: [{ at: 12, r: WIDE, p: RIGHT }, { at: 13, r: r(545, 8, 479, 290), p: r(545, 17, 479, 566) }, { at: 14, r: r(75, 12, 466, 342) }],
    spots: [{ at: 15, r: r(80, 14, 456, 56) }] },
  { at: 16, to: 20, word: 'Discord', sub: 'Mute, deafen or join a call.', src: page('rock/page-discord.png'),
    frames: [{ at: 16, r: WIDE, p: LEFT }, { at: 19, r: r(72, 12, 703, 342), p: r(72, 12, 229, 342) }],
    spots: [{ at: 17, r: r(72, 362, 229, 109) }, { at: 18, r: r(309, 362, 229, 109) }] },
  { at: 20, to: 24, word: 'Home Assistant', sub: 'Lights, heating and the front door.', src: page('rock/page-homeassistant.png'),
    frames: [{ at: 20, r: WIDE, p: LEFT }, { at: 23, r: r(72, 12, 644, 226), p: r(368, 12, 348, 226) }],
    spots: [{ at: 21, r: r(72, 479, 110, 109) }, { at: 22, r: r(72, 246, 229, 109) }] },
  { at: 24, to: 28, word: 'OBS', sub: 'Switch scenes and go live.', src: page('rock/page-obs.png'),
    frames: [{ at: 24, r: WIDE, p: RIGHT }, { at: 27, r: r(72, 12, 584, 342) }],
    spots: [{ at: 25, r: r(664, 187, 348, 167) }, { at: 26, r: r(902, 362, 110, 109) }] },
  { at: 28, to: 32, word: 'Automations', sub: 'When this happens, do that.', src: AUTO,
    frames: [{ at: 28, r: r(560, 180, 700, 432), p: r(560, 150, 700, 828) }, { at: 29, r: r(560, 760, 700, 432), p: r(560, 470, 700, 828) }],
    spots: [893, 943, 993].map((y, i) => ({ at: 29 + i, r: ROW(y) })) },
  { at: 32, to: 36, word: 'Music', sub: 'Synced lyrics, word by word.', src: MUSIC,
    frames: [{ at: 32, r: WIDE, p: r(480, 0, 540, 600) }, { at: 35, r: LY }],
    spots: [{ at: 33, r: PLAYER, p: null }, { at: 34, r: LY }] },
  { at: 52, to: 60, word: 'Extensions', sub: 'New widgets from the store.', url: 'dashhub.alexistb.com', src: STORE,
    frames: [{ at: 52, r: r(120, 0, 1360, 840), p: r(120, 0, 700, 828) },
      ...[600, 928, 1256, 1584, 1800].map((y, i) => ({ at: 54 + i, r: r(120, y, 1360, 840), p: r(120, y, 700, 828), ease: 8 }))],
    spots: [{ at: 58, r: CARD(0, 4) }, { at: 59, r: CARD(3, 4), p: CARD(1, 4) }] },
  { at: 60, to: 68, word: 'Profiles', sub: 'Download someone’s whole setup.', url: 'dashhub.alexistb.com/profiles', src: PROFILES,
    frames: [{ at: 60, r: r(110, 40, 1380, 852), p: r(120, 40, 700, 828) }, { at: 65, r: r(110, 300, 1380, 852), p: r(120, 300, 700, 828), ease: 9 }],
    spots: [
      ...[0, 1, 2, 3].map((i): Spot => ({ at: 61 + i, r: PROFILE(i), p: i < 2 ? undefined : null })),
      ...[4, 5].map((i): Spot => ({ at: 62 + i, r: PROFILE(i) })),
    ] },
];

// ---------------------------------------------------------------- a page seen through a window

const env = (f: number, at: number) => ramp(f, at - 1, 3, OUT) * (1 - ramp(f, at + 9, 12, IO));

const View: React.FC<{ src: Src; frame: number; rect: Rect; W: number; H: number; zoom: number; cover?: boolean; spots?: { r: Rect; e: number }[] }> = (
  { src, frame, rect, W, H, zoom, cover, spots = [] },
) => {
  const fit = cover ? Math.max(W / rect.w, H / rect.h) : Math.min(W / rect.w, H / rect.h);
  const k = fit * zoom;
  const iw = src.w * k, ih = src.h * k;
  const left = iw >= W ? clamp(W / 2 - (rect.x + rect.w / 2) * k, W - iw, 0) : (W - iw) / 2;
  const top = ih >= H ? clamp(H / 2 - (rect.y + rect.h / 2) * k, H - ih, 0) : (H - ih) / 2;
  const url = src.img(frame);
  const dim = Math.max(0, ...spots.map((s) => s.e));
  return (
    <div style={{ position: 'absolute', left, top, width: iw, height: ih }}>
      <Img src={url} style={{ position: 'absolute', left: 0, top: 0, width: iw, height: ih }} />
      {dim > 0 && <div style={{ position: 'absolute', inset: 0, background: C.ground, opacity: 0.45 * dim }} />}
      {spots.filter((s) => s.e > 0).map((s, i) => {
        const lift = 1 + s.e * Math.min(0.07, 18 / Math.max(s.r.w, s.r.h));
        return (
          <div key={i} style={{ position: 'absolute', left: s.r.x * k, top: s.r.y * k, width: s.r.w * k, height: s.r.h * k, borderRadius: 12 * k, overflow: 'hidden',
            transform: `scale(${lift})`, boxShadow: `0 0 0 ${3 * s.e}px ${C.accentHi}, 0 ${16 * k * s.e}px ${40 * k * s.e}px rgba(0,0,0,${0.55 * s.e})` }}>
            <Img src={url} style={{ position: 'absolute', left: -s.r.x * k, top: -s.r.y * k, width: iw, height: ih, maxWidth: 'none' }} />
          </div>
        );
      })}
    </div>
  );
};

// The framing at a frame: hard cuts on beats, eased steps where a framing has `ease`, a slow push in between.
function framingAt(f: number, frames: Framing[], portrait: boolean) {
  const pick = (fr: Framing) => (portrait ? fr.p ?? fr.r : fr.r);
  let i = frames.length - 1;
  while (i > 0 && f < b(frames[i].at)) i--;
  const fr = frames[i];
  let rect = pick(fr);
  if (fr.ease && i > 0) {
    const t = ramp(f, b(fr.at) - 1, fr.ease, OUT), prev = pick(frames[i - 1]);
    rect = r(lerp(prev.x, rect.x, t), lerp(prev.y, rect.y, t), lerp(prev.w, rect.w, t), lerp(prev.h, rect.h, t));
  }
  let c = i;
  while (c > 0 && frames[c].ease) c--;
  const next = frames.slice(c + 1).find((x) => !x.ease);
  return { rect, from: b(frames[c].at), to: next ? b(next.at) : undefined };
}

// ---------------------------------------------------------------- the feature layout: the name on one side, the real page on the other

const LAYOUT = {
  land: { panel: { x: 700, y: 190, W: 1130, H: 700 }, word: 92, sub: 38 },
  tall: { panel: { x: 50, y: 640, W: 980, H: 1160 }, word: 120, sub: 48 },
};

const Rise: React.FC<{ e: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ e, children, style }) => (
  <div style={{ ...style, opacity: e, transform: `translateY(${(1 - e) * 28}px)` }}>{children}</div>
);

const FeatureShot: React.FC<{ s: Shot; f: number; portrait: boolean }> = ({ s, f, portrait }) => {
  const L = portrait ? LAYOUT.tall : LAYOUT.land;
  const { W, H } = L.panel;
  const fr = framingAt(f, s.frames, portrait);
  const span = (fr.to ?? b(s.to)) - fr.from;
  const zoom = 1 + 0.035 * clamp((f - fr.from) / span, 0, 1);
  const spots = (s.spots ?? []).filter((x) => !(portrait && x.p === null)).map((x) => ({ r: (portrait && x.p) || x.r, e: env(f, b(x.at)) }));
  const e1 = ramp(f, b(s.at) - 1, 6, OUT), e2 = ramp(f, b(s.at + 1) - 1, 6, OUT);
  const text = (
    <>
      <Rise e={e1}><div style={{ fontSize: L.word, fontWeight: 620, lineHeight: 1.02, letterSpacing: '-0.025em', color: C.text }}>{s.word}</div></Rise>
      <Rise e={e2}><div style={{ fontSize: L.sub, fontWeight: 430, lineHeight: 1.25, color: C.text2, marginTop: portrait ? 22 : 26 }}>{s.sub}</div></Rise>
      {s.url && <Rise e={e2}><div style={{ fontSize: L.sub * 0.72, fontWeight: 500, color: C.accentHi, marginTop: portrait ? 18 : 22 }}>{s.url}</div></Rise>}
    </>
  );
  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      {portrait
        ? <div style={{ position: 'absolute', top: 200, left: 70, right: 70, textAlign: 'center' }}>{text}</div>
        : <div style={{ position: 'absolute', left: 110, width: 545, top: 0, bottom: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>{text}</div>}
      <div style={{ position: 'absolute', left: L.panel.x, top: L.panel.y, width: W, height: H, borderRadius: 30, overflow: 'hidden', background: '#120f16',
        boxShadow: `0 40px 110px rgba(0,0,0,.6), 0 0 0 1.5px ${C.line}` }}>
        <View src={s.src} frame={f} rect={fr.rect} W={W} H={H} zoom={zoom} spots={spots} />
      </div>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- the opening: the name, a phrase a beat

const Phrase: React.FC<{ f: number; at: number; children: React.ReactNode; style: React.CSSProperties }> = ({ f, at, children, style }) => (
  <Rise e={ramp(f, at % 1 ? Math.round((b(Math.floor(at)) + b(Math.ceil(at))) / 2) - 1 : b(at) - 1, 6, OUT)} style={style}>{children}</Rise>
);

const Intro: React.FC<{ f: number; portrait: boolean }> = ({ f, portrait }) => (
  <AbsoluteFill style={{ fontFamily: FONT, alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: portrait ? '0 70px' : 0 }}>
    <Phrase f={f} at={4} style={{ fontSize: portrait ? 150 : 140, fontWeight: 640, letterSpacing: '-0.03em', color: C.text, lineHeight: 1 }}>DashHub</Phrase>
    <Phrase f={f} at={5} style={{ fontSize: portrait ? 62 : 58, fontWeight: 440, color: C.text2, marginTop: portrait ? 44 : 34 }}>turns the screen on your desk</Phrase>
    <Phrase f={f} at={5.5} style={{ fontSize: portrait ? 62 : 58, fontWeight: 440, color: C.text, marginTop: 8 }}>
      into a <span style={{ color: C.accentHi }}>control deck</span> for your PC.
    </Phrase>
  </AbsoluteFill>
);

// ---------------------------------------------------------------- the chorus: the lyrics widget in Glow style, as big as the screen

const BAND = r(LY.x + 4, 96, LY.w - 8, 290);
const LyricsShot: React.FC<{ f: number; width: number; height: number }> = ({ f, width, height }) => {
  const [from, to] = f >= b(48) ? [b(48), b(52)] : f >= b(44) ? [b(44), b(48)] : [b(36), b(44)];
  const medium = f >= b(44) && f < b(48);
  const zoom = 1 + 0.025 * clamp((f - from) / (to - from), 0, 1);
  return <View src={MUSIC} frame={f} rect={medium ? r(72, 0, 940, 576) : BAND} W={width} H={height} zoom={zoom} cover={!medium} />;
};

// ---------------------------------------------------------------- the end

const EndCard: React.FC<{ f: number; portrait: boolean }> = ({ f, portrait }) => {
  const ms = ((f - b(68)) * 1000) / 30 + 230; // the logo's own thud lands on the next kick
  return (
    <AbsoluteFill style={{ fontFamily: FONT, alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: portrait ? '0 60px' : 0 }}>
      <Logo size={portrait ? 250 : 190} ms={ms} />
      <Phrase f={f} at={69} style={{ fontSize: portrait ? 132 : 112, fontWeight: 640, letterSpacing: '-0.03em', color: C.text, marginTop: portrait ? 40 : 28, lineHeight: 1 }}>DashHub</Phrase>
      <Phrase f={f} at={70} style={{ fontSize: portrait ? 60 : 54, fontWeight: 440, color: C.text, marginTop: portrait ? 34 : 26 }}>
        Everything on your PC, <span style={{ color: C.accentHi, whiteSpace: 'nowrap' }}>one tap away.</span>
      </Phrase>
      <Phrase f={f} at={71} style={{ fontSize: portrait ? 40 : 32, fontWeight: 440, color: C.text2, marginTop: portrait ? 44 : 34 }}>Free and open source · Windows and Linux</Phrase>
      <Phrase f={f} at={72} style={{ marginTop: portrait ? 28 : 22 }}>
        <div style={{ display: 'inline-block', fontSize: portrait ? 40 : 32, fontWeight: 520, color: C.onAccent, background: C.accent, borderRadius: 999, padding: portrait ? '14px 38px' : '11px 30px' }}>dashhub.alexistb.com</div>
      </Phrase>
    </AbsoluteFill>
  );
};

// ---------------------------------------------------------------- sound

// The song carries the film: a few effects, only on real actions, all under the music.
export const ROCK_SFX: Sfx[] = [
  cue('ping', Math.round((b(12) + b(13)) / 2), 0.3, 'Claude Code asks'),
  cue('flip', b(14) - 1, 0.26, 'tap on Allow'),
  ...[0, 1, 2].map((i) => cue('mouse', b(29 + i), 0.42, `action ${i + 1} added`)),
  cue('thud', b(69), 0.07, 'the logo lands'),
  cue('ping', b(72), 0.16, 'the address'),
];

// ---------------------------------------------------------------- the film

const SLAMS = [36, 52, 68]; // the only hits that move the whole frame: the chorus, the store, the logo

export const RockFilm: React.FC<{ bgm: boolean }> = ({ bgm }) => {
  const f = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const portrait = height > width;
  const [font] = useState(() => delayRender('font'));
  useEffect(() => {
    const face = new FontFace('Google Sans Flex', `url(${staticFile('fonts/GoogleSansFlex.woff2')}) format('woff2')`, { weight: '400 700' });
    face.load().then((loaded) => document.fonts.add(loaded), () => undefined).then(() => continueRender(font));
  }, [font]);
  const shot = SHOTS.find((s) => f >= b(s.at) && f < b(s.to));
  const punch = Math.max(0, ...SLAMS.map((n) => { const d = f - b(n); return d >= 0 && d < 12 ? 1 - OUT(d / 12) : 0; }));
  const fadeOut = ramp(f, ROCK_TOTAL - 10, 10, IO);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ opacity: 1 - fadeOut, background: C.ground, transform: `scale(${1 + 0.045 * punch})`, filter: punch > 0 ? `brightness(${1 + 0.28 * punch})` : undefined }}>
        {shot && <AbsoluteFill style={{ background: portrait
          ? 'radial-gradient(ellipse 80% 45% at 50% 64%, rgba(107,26,34,.34), rgba(107,26,34,0) 70%)'
          : 'radial-gradient(ellipse 50% 70% at 68% 50%, rgba(107,26,34,.34), rgba(107,26,34,0) 70%)' }} />}
        {f < b(8) && <Intro f={f} portrait={portrait} />}
        {shot && <FeatureShot s={shot} f={f} portrait={portrait} />}
        {f >= b(36) && f < b(52) && <LyricsShot f={f} width={width} height={height} />}
        {f >= b(68) && <EndCard f={f} portrait={portrait} />}
        <Grain frame={f} />
      </AbsoluteFill>
      {bgm && <Audio src={staticFile('audio/rock.wav')} volume={(x) => 0.7 * interpolate(x, [b(73), ROCK_TOTAL - 1], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />}
      {ROCK_SFX.map((s, i) => (
        <Sequence key={i} from={sfxFrom(s)} durationInFrames={s.frames} layout="none">
          <Audio src={staticFile(`audio/sfx/${s.src}`)} volume={s.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
