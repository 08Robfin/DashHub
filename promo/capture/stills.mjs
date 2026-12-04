// QA stills: bundles once, then renders the given frames of one composition to out/qa/.
// Usage: node capture/stills.mjs Store16x9 0 120 222 ...
import path from 'node:path';
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition } from '@remotion/renderer';

const [id, ...frames] = process.argv.slice(2);
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts') });
const composition = await selectComposition({ serveUrl, id, inputProps: { bgm: false } });
for (const frame of frames.map(Number)) {
  await renderStill({ serveUrl, composition, frame, output: `out/qa/${id}-${String(frame).padStart(4, '0')}.jpg`, imageFormat: 'jpeg', jpegQuality: 80, scale: 0.5, inputProps: { bgm: false } });
  console.log('frame', frame);
}
