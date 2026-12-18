import path from 'node:path';
import CopyWebpackPlugin from 'copy-webpack-plugin';
import type { Configuration } from 'webpack';
import grafanaConfig, { type Env } from './.config/webpack/webpack.config.ts';
import { copyFilePatterns } from './.config/bundler/copyFiles.ts';

export default async function config(env: Env): Promise<Configuration> {
  for (const pattern of copyFilePatterns) {
    if (pattern.from.startsWith('img/screenshots/')) {
      pattern.from = path.resolve('docs', path.basename(pattern.from));
    }
  }
  const base = await grafanaConfig(env);
  return {
    ...base,
    entry: { module: './module.ts' },
    plugins: [...(base.plugins ?? []), new CopyWebpackPlugin({ patterns: [{ from: '../LICENSES', to: 'LICENSES' }] })],
  };
}
