import React, { useId } from 'react';
import { AbsoluteFill, interpolate, staticFile } from 'remotion';
import { C, FONT, IO, OUT, hash, ramp } from './theme';

// ---- DashHub logo, with the product's own intro (web/src/styles/logo.css) replayed frame by frame ----
const KEYS = [{ x: 52, y: 55, fill: 'r' }, { x: 166, y: 55, fill: 's' }, { x: 166, y: 169, fill: 'c' }, { x: 52, y: 169, fill: 's' }];
// The linear() spring of lg-key, as (progress, value) stops.
const SPRING: [number, number][] = [[0, 0], [0.03, 0.039], [0.06, 0.136], [0.09, 0.263], [0.12, 0.402], [0.16, 0.581], [0.2, 0.737], [0.25, 0.884],
  [0.3, 0.979], [0.36, 1.037], [0.43, 1.054], [0.51, 1.042], [0.6, 1.02], [0.72, 1.002], [0.86, 0.997], [1, 1]];
const spring = (p: number) => interpolate(p, SPRING.map((s) => s[0]), SPRING.map((s) => s[1]), { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/** `ms` is the time since the intro started. Leave it out for the finished logo. */
export const Logo: React.FC<{ size: number; ms?: number }> = ({ size, ms = 1e6 }) => {
  const id = useId().replace(/:/g, '');
  const plate = clamp01(ms / 620);
  const thud = clamp01((ms - 860) / 420);
  const plateScale = (0.8 + 0.2 * OUT(plate)) * (1 - 0.028 * Math.sin(Math.PI * IO(thud)) * (thud > 0 && thud < 1 ? 1 : 0));
  const sheen = clamp01((ms - 980) / 900);
  return (
    <svg width={size} height={size} viewBox="0 0 320 320" style={{ display: 'block', overflow: 'visible' }}>
      <defs>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="0.16" y2="1"><stop offset="0" stopColor="#3b3f46" /><stop offset="1" stopColor="#292c33" /></linearGradient>
        <linearGradient id={`${id}r`} x1="0" y1="0" x2="0.1" y2="1"><stop offset="0" stopColor="#d52b3e" /><stop offset="1" stopColor="#cd2637" /></linearGradient>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0.15" y2="1"><stop offset="0" stopColor="#90939f" /><stop offset="1" stopColor="#818592" /></linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="0.1" y2="1"><stop offset="0" stopColor="#f64f4d" /><stop offset="1" stopColor="#ee4947" /></linearGradient>
        <linearGradient id={`${id}e`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".19" /><stop offset="1" stopColor="#fff" stopOpacity=".025" /></linearGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.5" stopColor="#fff" stopOpacity=".16" /><stop offset="1" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <clipPath id={`${id}p`}><rect x="8" y="8" width="304" height="304" rx="65" /></clipPath>
      </defs>
      <g transform={`translate(160 160) scale(${plateScale}) translate(-160 -160)`} opacity={clamp01(plate / 0.55)}>
        <rect x="8" y="8" width="304" height="304" rx="65" fill={`url(#${id}b)`} />
      </g>
      <g stroke={`url(#${id}e)`} strokeWidth="1.15">
        {KEYS.map((k, i) => {
          const p = clamp01((ms - 200 - i * 110) / 760);
          const e = spring(p);
          const cx = k.x + 51, cy = k.y + 51;
          const dx = (160 - cx) * (1 - e), dy = (163 - cy) * (1 - e), s = 0.25 + 0.75 * e;
          return <rect key={i} x={k.x} y={k.y} width={102} height={102} rx="26" fill={`url(#${id}${k.fill})`} opacity={clamp01(p / 0.3)}
            transform={`translate(${dx} ${dy}) translate(${cx} ${cy}) scale(${s}) translate(${-cx} ${-cy})`} />;
        })}
      </g>
      {sheen > 0 && sheen < 1 && (
        <g clipPath={`url(#${id}p)`}>
          <rect x="-200" y="-40" width="160" height="400" fill={`url(#${id}g)`} transform={`translate(${600 * IO(sheen)} 0) skewX(-18)`} />
        </g>
      )}
    </svg>
  );
};

// ---- Words that come into focus (shot card: blur-slide). y, blur and opacity share one progress. ----
export const Words: React.FC<{
  text: string; accent?: string; frame: number; from: number; to?: number; size: number; gap?: number; weight?: number;
  align?: 'center' | 'left'; color?: string; maxWidth?: number;
}> = ({ text, accent, frame, from, to, size, gap = 3, weight = 500, align = 'center', color = C.text, maxWidth }) => {
  // "|" forces a line break; words keep one running index so the stagger carries across lines.
  const lines = text.split('|');
  const out = to === undefined ? 0 : ramp(frame, to - 8, 8, IO);
  let index = 0;
  return (
    <div style={{ display: 'grid', justifyItems: align === 'center' ? 'center' : 'start', rowGap: '0.1em', fontFamily: FONT, fontSize: size, fontWeight: weight,
      letterSpacing: '-0.02em', lineHeight: 1.12, color, maxWidth, opacity: 1 - out, transform: `translateY(${-out * size * 0.18}px)` }}>
      {lines.map((line, n) => {
        const accentAt = accent ? line.indexOf(accent) : -1;
        let offset = 0;
        return (
          <div key={n} style={{ display: 'flex', flexWrap: 'wrap', justifyContent: align === 'center' ? 'center' : 'flex-start', columnGap: '0.27em' }}>
            {line.split(' ').map((word) => {
              const at = offset, i = index++;
              offset += word.length + 1;
              const p = ramp(frame, from + i * gap, 20, OUT);
              const hot = accentAt >= 0 && at >= accentAt && at < accentAt + accent!.length;
              return <span key={i} style={{ display: 'inline-block', opacity: p, color: hot ? C.accentHi : undefined,
                transform: `translateY(${(1 - p) * 0.38}em)`, filter: p < 1 ? `blur(${(1 - p) * size * 0.11}px)` : undefined }}>{word}</span>;
            })}
          </div>
        );
      })}
    </div>
  );
};

// ---- A finger on the glass: a soft dot, in the Hub's own 1024x600 coordinates ----
export const Touch: React.FC<{ x: number; y: number; opacity: number; press?: number; ring?: number }> = ({ x, y, opacity, press = 0, ring = 0 }) => (
  <>
    {ring > 0 && ring < 1 && <div style={{ position: 'absolute', left: x - 30, top: y - 30, width: 60, height: 60, borderRadius: '50%',
      border: '1.5px solid rgba(255,255,255,.7)', opacity: (1 - ring) * 0.8, transform: `scale(${0.6 + ring * 1.3})` }} />}
    <div style={{ position: 'absolute', left: x - 21, top: y - 21, width: 42, height: 42, borderRadius: '50%', opacity,
      background: 'radial-gradient(circle at 40% 35%, rgba(255,255,255,.55), rgba(255,255,255,.2))', border: '1px solid rgba(255,255,255,.55)',
      boxShadow: '0 4px 14px rgba(0,0,0,.45)', transform: `scale(${1 - press * 0.2})` }} />
  </>
);

// ---- The room: DashHub's ground colour, the red haze of its README art, a vignette, slow dust ----
export const Room: React.FC<{ frame: number; warmth?: number; dust?: number }> = ({ frame, warmth = 1, dust = 1 }) => (
  <AbsoluteFill style={{ background: C.ground }}>
    <AbsoluteFill style={{ opacity: warmth, background:
      'radial-gradient(ellipse 70% 55% at 18% 0%, rgba(107,26,34,.5), transparent 70%), radial-gradient(ellipse 60% 50% at 92% 100%, rgba(52,26,84,.34), transparent 70%)' }} />
    {dust > 0 && Array.from({ length: 22 }, (_, i) => {
      const x = hash(i) * 100, y = (hash(i + 40) * 100 - frame * (0.012 + hash(i + 80) * 0.02) + 200) % 100;
      const size = 2 + hash(i + 120) * 3;
      return <div key={i} style={{ position: 'absolute', left: `${x + Math.sin(frame / 90 + i) * 0.6}%`, top: `${y}%`, width: size, height: size, borderRadius: '50%',
        background: 'rgba(241,200,196,.9)', opacity: dust * (0.1 + 0.22 * hash(i + 160)) * (0.6 + 0.4 * Math.sin(frame / 40 + i * 2)), filter: `blur(${hash(i + 200) * 2}px)` }} />;
    })}
  </AbsoluteFill>
);

export const Vignette: React.FC = () => (
  <AbsoluteFill style={{ background: 'radial-gradient(ellipse 75% 75% at 50% 48%, transparent 55%, rgba(4,3,8,.72) 100%)', pointerEvents: 'none' }} />
);

// Fine film grain: one noise tile, moved every frame. It also dithers the dark gradients, which otherwise band once encoded.
// (An SVG turbulence filter looks the same and made every frame several times slower to render.)
export const Grain: React.FC<{ frame: number }> = ({ frame }) => (
  <AbsoluteFill style={{ opacity: 0.09, mixBlendMode: 'overlay', pointerEvents: 'none', backgroundImage: `url(${staticFile('textures/grain.png')})`,
    backgroundPosition: `${Math.floor(hash(frame) * 512)}px ${Math.floor(hash(frame + 7) * 512)}px` }} />
);
