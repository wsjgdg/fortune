// Pure shape adapters: Bitbucket REST payload -> the records the engine reasons about.
// No I/O here, so the harness can feed captured payloads straight in.

const ISSUE_KEY = /\b([A-Z][A-Z0-9]{1,9}-\d{1,6})\b/g;

export function extractIssueKeys(text) {
  const keys = new Set();
  for (const m of String(text || '').matchAll(ISSUE_KEY)) keys.add(m[1]);
  return [...keys];
}

export function normalizePr(raw) {
  return {
    id: String(raw.id),
    title: raw.title || '',
    description: raw.description || '',
    state: raw.state || '',
    authorId: raw.author?.uuid || raw.author?.display_name || 'unknown',
    authorName: raw.author?.display_name || raw.author?.nickname || 'unknown',
    createdOn: raw.created_on,
    updatedOn: raw.updated_on || raw.created_on,
    url: raw.links?.html?.href || '',
    branch: raw.source?.branch?.name || '',
    issueKeys: extractIssueKeys(
      `${raw.title || ''} ${raw.description || ''} ${raw.source?.branch?.name || ''}`
    ),
    files: raw.files || [],
  };
}

export function normalizeComment(raw, prId) {
  const text = raw.content?.raw || raw.text || '';
  return {
    id: String(raw.id),
    prId: String(raw.prId || prId),
    text,
    authorId: raw.user?.uuid || raw.user?.display_name || raw.authorId || 'unknown',
    authorName: raw.user?.display_name || raw.user?.nickname || raw.authorName || 'unknown',
    createdOn: raw.created_on || raw.createdOn,
    path: raw.inline?.path || raw.path || null,
    deleted: Boolean(raw.deleted),
    // Precedent's own write-backs are decisions, not objections. They must not be clustered.
    isPrecedentRecord: /<!--\s*precedent:decision/i.test(text),
  };
}
