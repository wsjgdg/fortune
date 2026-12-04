// Renders the pull request panel outside Bitbucket.
//
// The panel is the only part of this app a reviewer sees without an agent, and Forge serves it
// with `cache-control: immutable` — a stale asset keeps showing the old UI for weeks, which
// makes "the fix did not work" indistinguishable from "you are looking at the old bundle".
// Rendering it locally first separates those two cases.
//
//   node --import ./harness/register.mjs harness/preview.mjs
//
// Writes harness/preview/{index.html,app.js,styles.css} and prints the path to open.
// `?state=skeleton` holds the resolver open; `?state=empty` returns a panel with no findings.

import { createRequire } from 'node:module';
import { mkdir, writeFile, copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { prPanel } from '../precedent/src/index.js';

// esbuild is a dev dependency of the app, not of the harness. Resolve it from there so the
// harness does not need a node_modules of its own.
const { build } = createRequire(
  new URL('../precedent/package.json', import.meta.url),
)('esbuild');

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, 'preview');
const src = join(here, '..', 'precedent', 'src');

const context = {
  extension: {
    repository: { uuid: 'repo-uuid', name: 'payments-service' },
    pullRequest: { id: 5810 },
  },
};

const data = await prPanel({
  call: { payload: { repositoryUuid: 'repo-uuid', pullRequestId: 5810, scanLimit: 30 } },
  context: { workspaceId: 'ws-uuid', extension: {} },
});
if (!data.ok) throw new Error(`prPanel failed: ${data.error}`);

const empty = { ...data, findings: [] };

/** The state after a reviewer dismissed the top finding: one fewer row, one reported hidden. */
const dismissed = {
  ...data,
  findings: data.findings.slice(1),
  dismissed: [{ ...data.findings[0], dismissedOn: '2026-12-04' }],
};

/** Stand-in for @forge/bridge. The panel talks to the platform through exactly these two. */
const bridgeStub = {
  name: 'forge-bridge-stub',
  setup(b) {
    b.onResolve({ filter: /^@forge\/bridge$/ }, () => ({
      path: 'bridge',
      namespace: 'stub',
    }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
      loader: 'js',
      contents: `
        const DATA = ${JSON.stringify(data)};
        const EMPTY = ${JSON.stringify(empty)};
        const DISMISSED = ${JSON.stringify(dismissed)};
        const CONTEXT = ${JSON.stringify(context)};
        export const view = { getContext: async () => CONTEXT };
        export const invoke = async (key, payload) => {
          if (key === 'recordPanelFeedback') return { ok: true, action: payload.action };
          const state = location.search;
          if (state.includes('skeleton')) return new Promise(() => {});
          if (state.includes('empty')) return EMPTY;
          if (state.includes('dismissed')) return DISMISSED;
          return DATA;
        };
      `,
    }));
  },
};

await mkdir(out, { recursive: true });

await build({
  entryPoints: [join(src, 'ui', 'app.js')],
  bundle: true,
  format: 'iife',
  outfile: join(out, 'app.js'),
  plugins: [bridgeStub],
  logLevel: 'warning',
});

await copyFile(join(src, 'static', 'styles.css'), join(out, 'styles.css'));

await writeFile(
  join(out, 'index.html'),
  `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Precedent panel preview</title>
    <link rel="stylesheet" href="styles.css" />
  </head>
  <body>
    <div id="root"><p class="note">Reading this repository's review history…</p></div>
    <script src="app.js"></script>
  </body>
</html>
`,
);

const total = data.findings.reduce((n, f) => n + f.quotes.length, 0);
process.stdout.write(
  `${join(out, 'index.html')}\n` +
    `${data.findings.length} findings · ${total} quotes · ` +
    `${data.stats.pullRequestsScanned} PRs scanned\n`,
);
