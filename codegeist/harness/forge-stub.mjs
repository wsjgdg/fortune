// A local stand-in for @forge/api, used only by the harness.
//
// Implements exactly the surface src/source.js touches — requestBitbucket, route,
// routeFromAbsolute, storage — over the captured fixture instead of the network. This lets the
// real handlers run end to end (pagination, field selection, POST body) without deploying.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(
  readFileSync(join(here, 'fixtures', 'payments-service.json'), 'utf8')
);

export const calls = [];

function json(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Error',
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

function paginate(values, pageLen, url) {
  const page = Number(new URL(url, 'https://x').searchParams.get('pagelen') || pageLen);
  return { values: values.slice(0, page), next: values.length > page ? `${url}&page=2` : null };
}

function handle(url, options = {}) {
  calls.push({ url, method: options.method || 'GET' });
  const path = url.split('?')[0];
  const abs = `https://api.bitbucket.org${path}`;

  // POST a comment (record-decision write-back)
  if (options.method === 'POST' && /\/pullrequests\/\d+\/comments$/.test(path)) {
    const prId = Number(path.match(/\/pullrequests\/(\d+)\/comments$/)[1]);
    const body = JSON.parse(options.body || '{}');
    fixture.comments.push({
      id: 99000 + fixture.comments.length,
      prId,
      inline: null,
      user: { display_name: 'You' },
      created_on: new Date().toISOString(),
      content: { raw: body.content?.raw || '' },
    });
    return json({
      id: 99000 + fixture.comments.length - 1,
      links: { html: { href: `${abs.replace('/2.0', '')}#comment-1` } },
    }, 201);
  }

  const listMatch = path.match(/\/pullrequests$/);
  if (listMatch) {
    const merged = fixture.pullrequests.filter((p) => p.state === 'MERGED');
    return json(paginate(merged, 50, url));
  }

  // Repository identity. The UI extension knows its place only as braced UUIDs, and Bitbucket
  // accepts one in either path segment, so this is the single call that turns a UUID pair into
  // the workspace/repo slugs the panel needs to build pull request links.
  const identity = path.match(/\/repositories\/([^/]+)\/([^/]+)$/);
  if (identity) {
    return json({
      full_name: 'acme/payments-service',
      slug: 'payments-service',
      workspace: { slug: 'acme', uuid: identity[1] },
    });
  }

  const diffstat = path.match(/\/pullrequests\/(\d+)\/diffstat$/);
  if (diffstat) {
    const pr = fixture.pullrequests.find((p) => String(p.id) === diffstat[1]);
    return json({
      values: (pr?.files || []).map((f) => ({ new: { path: f }, old: { path: f } })),
      next: null,
    });
  }

  const comments = path.match(/\/pullrequests\/(\d+)\/comments$/);
  if (comments) {
    const all = fixture.comments.filter((c) => String(c.prId) === comments[1]);
    return json(paginate(all, 100, url));
  }

  const single = path.match(/\/pullrequests\/(\d+)$/);
  if (single) {
    const pr = fixture.pullrequests.find((p) => String(p.id) === single[1]);
    if (!pr) return json({ error: { message: 'not found' } }, 404);
    return json(pr);
  }

  return json({ error: { message: `unstubbed route ${url}` } }, 404);
}

const client = {
  requestBitbucket: async (url, options) => handle(String(url), options),
};

const api = {
  asUser: () => client,
  asApp: () => client,
};

export default api;

/** Mirrors @forge/api's `route` tagged template: returns the interpolated path. */
export function route(strings, ...values) {
  return strings.reduce((acc, s, i) => acc + s + (values[i] ?? ''), '');
}

export function routeFromAbsolute(url) {
  return String(url);
}

const store = new Map();

/** Stand-in for @forge/kvs. Same surface the app uses: get / set / delete. */
export const kvs = {
  get: async (key) => store.get(key),
  set: async (key, value, options) => {
    store.set(key, value);
    if (options?.ttl) store.set(`${key}:ttl`, options.ttl);
  },
  delete: async (key) => {
    store.delete(key);
  },
};
