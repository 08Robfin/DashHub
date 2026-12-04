import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setJpegQuality(95);
Config.setOverwriteOutput(true);
Config.setChromiumOpenGlRenderer('angle');
// A render tab uses about 3 GB (4K textures, large 3D layers): two at once is safe beside a normal desktop session.
Config.setConcurrency(2);
