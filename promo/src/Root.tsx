import React from 'react';
import { Composition } from 'remotion';
import { Film } from './Film';
import { FPS, TOTAL } from './timeline';

export const Root: React.FC = () => (
  <>
    <Composition id="Launch16x9" component={Film} defaultProps={{ bgm: true }} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />
    <Composition id="Launch9x16" component={Film} defaultProps={{ bgm: true }} durationInFrames={TOTAL} fps={FPS} width={1080} height={1920} />
  </>
);
