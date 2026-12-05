import React, { useEffect, useState } from 'react';
import { AbsoluteFill, Audio, Img, Sequence, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import take from '../public/textures/approvals.json';
import { Cam, Hub, SH, SW, Stage, U, camAt } from './Hub';
import { Grain, Room, Touch, Vignette, Words } from './parts';
import { Lockup } from './Store';
import { C, FONT, IO, MOVE, OUT, mix, ramp } from './theme';
import { Sfx, cue, sfxFrom } from './sound';
import { bar, beatF } from './timeline';

// The approvals film, 16:9: Claude Code asks for a permission in the terminal, and every request is answered on the Hub.
// Same room, Hub, type, colours and soundtrack as the launch film. Its drop (bar 4) lands on the second request.
// The Hub is the real one (capture/capture.mjs approvals): its frame 0 is film frame TAKE.

export const APPROVE_TOTAL = 480;
const TAKE = bar(2) - 6;
const LOCK = bar(6, 3) + 6;
const ev = (i: number) => take.events[i].frame + TAKE;
const REQ = [bar(2, 1), bar(4), bar(5)];
const TAP = { allow1: ev(0), allow2: ev(1), answer: ev(2), pick: ev(3), send: ev(4), close: ev(5) };

// ---------------------------------------------------------------- the terminal

const MONO = '"Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace';
const TW = 860, TH = 520, TBAR = 40;
const PROMPT = bar(1);

const Line: React.FC<{ frame: number; at: number; children: React.ReactNode; color?: string }> = ({ frame, at, children, color = C.text }) => {
  const p = ramp(frame, at, 8, OUT);
  return <div style={{ opacity: p, transform: `translateY(${(1 - p) * 6 * U}px)`, color, whiteSpace: 'pre' }}>{children}</div>;
};

const Terminal: React.FC<{ frame: number }> = ({ frame }) => {
  const box = ramp(frame, PROMPT, 10, OUT);
  const glow = 0.5 + 0.5 * Math.sin((frame - PROMPT) / 5);
  const dim = { color: C.text2 };
  return (
    <div style={{ position: 'absolute', left: (-TW / 2) * U, top: (-TH / 2) * U, width: TW * U, height: TH * U, borderRadius: 14 * U, overflow: 'hidden',
      background: '#0f0c10', boxShadow: `0 ${40 * U}px ${90 * U}px rgba(0,0,0,.7), 0 0 0 ${U}px ${C.line}, 0 0 ${160 * U}px rgba(150,34,46,.45)` }}>
      <div style={{ height: TBAR * U, background: '#1a1418', borderBottom: `${U}px solid ${C.line}`, display: 'flex', alignItems: 'center', gap: 9 * U, paddingLeft: 18 * U, position: 'relative' }}>
        {[0, 1, 2].map((i) => <div key={i} style={{ width: 12 * U, height: 12 * U, borderRadius: '50%', background: C.raise }} />)}
        <div style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', fontFamily: FONT, fontSize: 15 * U, color: C.text2 }}>claude · ~/code/storefront</div>
      </div>
      <div style={{ padding: `${20 * U}px ${26 * U}px`, fontFamily: MONO, fontSize: 17 * U, lineHeight: 1.55, color: C.text, display: 'grid', rowGap: 2 * U }}>
        <Line frame={frame} at={2} color={C.text2}>{'> fix the checkout retries and push'}</Line>
        <Line frame={frame} at={14}><span style={{ color: C.accentHi }}>●</span> Update(src/checkout/retry.ts) <span style={dim}>+24 −6</span></Line>
        <Line frame={frame} at={26}><span style={{ color: C.accentHi }}>●</span> Bash(pnpm test --filter checkout) <span style={dim}>42 passed</span></Line>
        <Line frame={frame} at={38}><span style={{ color: C.accentHi }}>●</span> Tests pass. Pushing the fix.</Line>
        <div style={{ marginTop: 14 * U, padding: `${12 * U}px ${18 * U}px`, borderRadius: 8 * U, opacity: box, transform: `translateY(${(1 - box) * 10 * U}px)`,
          border: `${1.5 * U}px solid rgba(229,113,117,${0.55 + 0.45 * glow * box})`, boxShadow: `0 0 ${24 * U * glow}px rgba(229,113,117,.25)`, whiteSpace: 'pre' }}>
          <div style={{ color: C.accentHi, fontWeight: 600 }}>Bash command</div>
          <div>{'  git push origin main'}</div>
          <div style={dim}>{'  Push the checkout retry fix'}</div>
          <div style={{ marginTop: 8 * U }}>Do you want to proceed?</div>
          <div><span style={{ color: C.accentHi }}>❯</span> 1. Yes</div>
          <div style={dim}>{'  2. Yes, and don’t ask again'}</div>
          <div style={dim}>{'  3. No'}</div>
        </div>
      </div>
    </div>
  );
};

const Desk: React.FC<{ frame: number }> = ({ frame }) => {
  const enter = ramp(frame, 0, 16, OUT), leave = ramp(frame, TAKE - 6, 12, IO);
  const cam = camAt(frame, [
    { f: 0, cam: {} },
    { f: PROMPT, cam: { s: 1.06, ry: -3, rx: -2, fy: 20 }, ease: IO },
    { f: PROMPT + 18, cam: { s: 1.32, ry: 2, rx: -1, fy: 80, fx: -60 }, ease: MOVE },
    { f: TAKE + 6, cam: { s: 1.4, ry: 6, fx: -40 }, ease: IO },
  ], { s: 1.0, rx: -6, ry: -12, fx: 0, fy: 0, x: 960, y: 500 });
  return (
    <Stage cam={cam} style={{ opacity: Math.min(enter, 1 - leave), filter: leave > 0 ? `blur(${leave * 16}px)` : enter < 1 ? `blur(${(1 - enter) * 12}px)` : undefined }}>
      <Terminal frame={frame} />
    </Stage>
  );
};

// ---------------------------------------------------------------- the Hub

const fill: React.CSSProperties = { position: 'absolute', left: 0, top: 0, width: SW, height: SH, maxWidth: 'none' };
const pad = (n: number) => String(n).padStart(4, '0');

const Screen: React.FC<{ frame: number }> = ({ frame }) => {
  const j = Math.max(0, Math.min(take.frames - 1, frame - TAKE));
  // The Hub removes a banner or a sheet in a single frame: each of those changes is a five-frame dissolve instead.
  const cut = take.cuts.find((at) => j >= at && j < at + 5);
  return (
    <>
      <Img src={staticFile(`textures/approvals/${pad(cut === undefined ? j : cut - 1)}.jpg`)} style={fill} />
      {cut !== undefined && <Img src={staticFile(`textures/approvals/${pad(j)}.jpg`)} style={{ ...fill, opacity: (j - cut + 1) / 6 }} />}
      {take.events.map((e) => {
        const seen = Math.min(ramp(j, e.frame - 12, 6, IO), 1 - ramp(j, e.frame + 2, 5, IO));
        const press = Math.min(ramp(j, e.frame - 3, 3, IO), 1 - ramp(j, e.frame + 1, 5, IO));
        return seen > 0 ? <Touch key={e.frame} x={e.x} y={mix(e.y + 26, e.y, ramp(j, e.frame - 12, 9, OUT))} opacity={seen} press={press} ring={ramp(j, e.frame, 8, OUT)} /> : null;
      })}
    </>
  );
};

const focus = (x: number, y: number) => ({ fx: x - SW / 2, fy: y - SH / 2 });
function hubCam(frame: number): Cam {
  return camAt(frame, [
    { f: TAKE, cam: {} },
    { f: REQ[0], cam: { s: 1.02, ry: -5, rx: -3, fy: 0, y: 500 }, ease: IO },
    { f: REQ[0] + 16, cam: { s: 2.05, ry: -4, rx: -1, ...focus(800, 165), y: 520 }, ease: MOVE },
    { f: TAP.allow1, cam: { s: 2.12, ry: -2 } },
    { f: TAP.allow1 + 16, cam: { s: 1.22, ry: 3, rx: -2, ...focus(560, 300), y: 480 }, ease: MOVE },
    { f: REQ[1], cam: { s: 1.26, ry: 5 } },
    { f: REQ[1] + 12, cam: { s: 2.05, ry: 4, rx: -1, ...focus(810, 160), y: 520 }, ease: MOVE },
    { f: TAP.allow2, cam: { s: 2.1, ry: 2 } },
    { f: REQ[2] + 4, cam: { s: 1.9, ry: -2, ...focus(800, 140), y: 520 }, ease: MOVE },
    { f: TAP.answer + 2, cam: { s: 1.94 } },
    { f: TAP.answer + 16, cam: { s: 1.55, ry: -4, rx: -1, ...focus(380, 260), y: 500 }, ease: MOVE },
    { f: TAP.send, cam: { s: 1.62, ry: -2, ...focus(330, 300) }, ease: IO },
    { f: TAP.close + 2, cam: { s: 1.3, ry: 2, ...focus(560, 250) }, ease: MOVE },
    { f: LOCK + 10, cam: { s: 1.0, ry: 9, rx: -4, ...focus(512, 330) }, ease: IO },
  ], { s: 0.78, rx: -6, ry: -16, fx: 0, fy: 30, x: 960, y: 470 });
}

const Device: React.FC<{ frame: number }> = ({ frame }) => {
  const enter = ramp(frame, TAKE - 8, 16, OUT), leave = ramp(frame, LOCK - 4, 12, IO);
  return (
    <Stage cam={hubCam(frame)} style={{ opacity: Math.min(enter, 1 - leave), filter: leave > 0 ? `blur(${leave * 16}px)` : enter < 1 ? `blur(${(1 - enter) * 12}px)` : undefined }}>
      <Hub lit={0.9}><Screen frame={frame} /></Hub>
    </Stage>
  );
};

// ---------------------------------------------------------------- captions and sound

type Caption = { from: number; to: number; text: string; accent: string };
const LINES: Caption[] = [
  { from: 8, to: TAKE - 2, text: 'Claude Code needs your OK.', accent: 'your OK.' },
  { from: REQ[0] + 4, to: REQ[1] - 4, text: 'Give it from your Nest Hub.', accent: 'Nest Hub.' },
  { from: REQ[1] + 4, to: REQ[2] - 2, text: 'Allow a command or an edit.', accent: 'an edit.' },
  { from: REQ[2] + 4, to: LOCK - 4, text: 'Answer its questions too.', accent: 'its questions' },
];

const Captions: React.FC<{ frame: number }> = ({ frame }) => {
  const { width } = useVideoConfig();
  const line = LINES.find((c) => frame >= c.from - 2 && frame < c.to);
  const band = Math.min(ramp(frame, 4, 14, IO), 1 - ramp(frame, LOCK - 9, 9, IO));
  return (
    <>
      {band > 0 && <AbsoluteFill style={{ opacity: band, background: 'linear-gradient(0deg, rgba(8,7,13,.97) 0%, rgba(8,7,13,.9) 14%, rgba(8,7,13,.5) 23%, rgba(8,7,13,0) 32%)' }} />}
      {line && (
        <div style={{ position: 'absolute', left: 0, width, bottom: 74, display: 'grid', justifyItems: 'center' }}>
          <Words text={line.text} accent={line.accent} frame={frame} from={line.from} to={line.to} size={66} maxWidth={width - 200} />
        </div>
      )}
    </>
  );
};

export const APPROVE_SFX: Sfx[] = [
  ...[14, 26, 38].map((f, i) => cue('relay', f + 2, 0.16, `terminal line ${i + 2}`)),
  cue('ping', PROMPT + 2, 0.36, 'the permission prompt in the terminal'),
  cue('whoosh', TAKE + 2, 0.24, 'to the Hub'),
  ...REQ.map((f, i) => cue('ping', f + 4, 0.48, `request ${i + 1} reaches the Hub`)),
  cue('flip', TAP.allow1, 0.55, 'Allow'),
  cue('flip', TAP.allow2, 0.55, 'Allow'),
  cue('swish', TAP.answer + 2, 0.42, 'Answer opens the question'),
  cue('relay', TAP.pick, 0.3, 'pick Stripe'),
  cue('flip', TAP.send, 0.55, 'Send'),
  cue('swish', TAP.close + 2, 0.34, 'the sheet closes'),
  cue('riser', LOCK, 0.36, 'build into the name'),
  cue('thud', LOCK + 8, 0.34, 'logo lands'),
  cue('ping', LOCK + beatF(4.5) + 4, 0.42, 'rule under the tagline'),
];

// ---------------------------------------------------------------- the film

export const ApproveFilm: React.FC<{ bgm: boolean }> = ({ bgm }) => {
  const frame = useCurrentFrame();
  const [font] = useState(() => delayRender('font'));
  useEffect(() => {
    const face = new FontFace('Google Sans Flex', `url(${staticFile('fonts/GoogleSansFlex.woff2')}) format('woff2')`, { weight: '400 700' });
    face.load().then((loaded) => document.fonts.add(loaded), () => undefined).then(() => continueRender(font));
  }, [font]);
  const fadeOut = ramp(frame, APPROVE_TOTAL - 16, 16, IO);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <AbsoluteFill style={{ opacity: 1 - fadeOut }}>
        <Room frame={frame} warmth={mix(0.6, 1, ramp(frame, 0, 60, IO))} />
        {frame < TAKE + 8 && <Desk frame={frame} />}
        {frame >= TAKE - 8 && frame < LOCK + 10 && <Device frame={frame} />}
        {frame >= LOCK - 8 && <Lockup frame={frame} portrait={false} text={{ from: LOCK, line: 'Claude asks. You tap.', tall: 'Claude asks.|You tap.', accent: 'You tap.',
          sub: 'Free · Windows and Linux · works with Claude Code', subTall: 'Free · Windows and Linux' }} />}
        <Vignette />
        <Captions frame={frame} />
        <Grain frame={frame} />
      </AbsoluteFill>
      {bgm && <Audio src={staticFile('audio/bgm.wav')} volume={(f) => 0.5 * interpolate(f, [APPROVE_TOTAL - 50, APPROVE_TOTAL - 2], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' })} />}
      {APPROVE_SFX.map((s, i) => (
        <Sequence key={i} from={sfxFrom(s)} durationInFrames={s.frames} layout="none">
          <Audio src={staticFile(`audio/sfx/${s.src}`)} volume={s.volume} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
