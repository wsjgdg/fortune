// Loader hook that redirects the Forge SDK bare specifiers to the local stand-in,
// so the harness exercises the real handlers without a deploy.
//
//   node --import ./harness/register.mjs harness/handlers.mjs

const stubUrl = new URL('./forge-stub.mjs', import.meta.url).href;

const STUBBED = new Set(['@forge/api', '@forge/kvs']);

export async function resolve(specifier, context, nextResolve) {
  if (STUBBED.has(specifier)) {
    return { url: stubUrl, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
