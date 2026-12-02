// Calm states the router falls back to: not found, screen unavailable, screen failed.
import { ILLUSTRATIONS } from '../../kit/illustrations.js';
import { icon } from '../../kit/glyph.js';
import { h, holder } from '../home/dom.js';

function state(root, { art, title, text, actions }) {
  root.replaceChildren(
    h('div', { class: 'cm-container nf' },
      h('div', { class: 'cm-state', role: 'status' },
        holder('cm-state__art', ILLUSTRATIONS[art]()),
        h('h1', { class: 'cm-state__title t-h3', text: title }),
        h('p', { text }),
        h('div', { class: 'cm-row' }, ...actions))));
  document.title = `${title} · Coalmine`;
}

const homeLink = (ctx, primary = true) => {
  const a = h('a', { class: `cm-btn ${primary ? 'cm-btn--primary' : 'cm-btn--secondary'}`, href: '#/' }, 'Back to home');
  a.insertAdjacentHTML('afterbegin', icon('back'));
  return a;
};

/** Route table fallback: anything that is not a known hash. */
export function mount(root, params, ctx) {
  const where = params?.hash && params.hash !== '#' ? params.hash : 'this address';
  state(root, {
    art: 'notFound',
    title: 'There is nothing at this address',
    text: `${where.length > 60 ? where.slice(0, 57) + '...' : where} is not a page in Coalmine. Go back to the start to pick an agent or open a saved run.`,
    actions: [homeLink(ctx)],
  });
  return () => {};
}
export const mountNotFound = mount;

/** The screen module is missing or still being built. */
export function mountUnavailable(root, ctx, { name, retry }) {
  const again = h('button', { class: 'cm-btn cm-btn--secondary', type: 'button', on: { click: () => retry?.() } }, 'Try again');
  state(root, {
    art: 'empty',
    title: 'This screen is not available yet',
    text: `The ${name} screen could not be loaded. Nothing you ran has been lost. Try again in a moment, or go back to the start.`,
    actions: [homeLink(ctx), again],
  });
}

/** The screen loaded but threw while opening. */
export function mountFailed(root, ctx, { name, error, retry }) {
  console.error(error);
  const again = h('button', { class: 'cm-btn cm-btn--secondary', type: 'button', on: { click: () => retry?.() } }, 'Try again');
  state(root, {
    art: 'error',
    title: `The ${name} screen could not open`,
    text: 'Something went wrong while drawing it. Your runs and files are untouched. Try again, or go back to the start.',
    actions: [homeLink(ctx), again],
  });
}
