// Loader hook that redirects the bare specifier `@forge/api` to the local stand-in,
// so the harness exercises the real handlers without a deploy.
//
//   node --import ./harness/register.mjs harness/handlers.mjs

import { register } from 'node:module';
import { pathToFileURL } from 'node:url';

register('./hooks.mjs', pathToFileURL(import.meta.filename || import.meta.url));
