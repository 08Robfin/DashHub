import React from 'react';
import { Composition } from 'remotion';
import { ApproveFilm, APPROVE_TOTAL } from './Approve';
import { AutomateFilm, AUTO_TOTAL } from './Automate';
import { Film } from './Film';
import { RockFilm, ROCK_TOTAL } from './Rock';
import { StoreFilm, STORE_TOTAL } from './Store';
import { FPS, TOTAL } from './timeline';

export const Root: React.FC = () => (
  <>
    <Composition id="Launch16x9" component={Film} defaultProps={{ bgm: true }} durationInFrames={TOTAL} fps={FPS} width={1920} height={1080} />
    <Composition id="Launch9x16" component={Film} defaultProps={{ bgm: true }} durationInFrames={TOTAL} fps={FPS} width={1080} height={1920} />
    <Composition id="Store16x9" component={StoreFilm} defaultProps={{ bgm: true }} durationInFrames={STORE_TOTAL} fps={FPS} width={1920} height={1080} />
    <Composition id="Store9x16" component={StoreFilm} defaultProps={{ bgm: true }} durationInFrames={STORE_TOTAL} fps={FPS} width={1080} height={1920} />
    <Composition id="Automate9x16" component={AutomateFilm} defaultProps={{ bgm: true }} durationInFrames={AUTO_TOTAL} fps={FPS} width={1080} height={1920} />
    <Composition id="Approve16x9" component={ApproveFilm} defaultProps={{ bgm: true }} durationInFrames={APPROVE_TOTAL} fps={FPS} width={1920} height={1080} />
    <Composition id="Rock16x9" component={RockFilm} defaultProps={{ bgm: true }} durationInFrames={ROCK_TOTAL} fps={FPS} width={1920} height={1080} />
  </>
);
