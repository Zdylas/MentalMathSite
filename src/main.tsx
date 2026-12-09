import { render } from 'solid-js/web';
import { App } from './App';
import { engine } from './engine';
import { stats } from './stats';
import { store } from './store';
import { ui } from './ui';

const bundledFonts = import.meta.glob<string>('../fonts/AtkinsonHyperlegible-*.{woff2,ttf}', {
  eager: true,
  query: '?url',
  import: 'default',
});
for (const [variant, weight] of [['Regular', '400'], ['Bold', '700']]) {
  const path = '../fonts/AtkinsonHyperlegible-' + variant;
  const font = bundledFonts[path + '.woff2'] || bundledFonts[path + '.ttf'];
  if (font) {
    document.fonts.add(new FontFace('Atkinson Hyperlegible', `url("${font}")`, {
      weight,
      display: 'swap',
    }));
  }
}

if (import.meta.env.MODE === 'test') {
  Object.assign(window, { ZT: { engine, stats, store, ui } });
}

render(() => <App />, document.getElementById('root')!);
