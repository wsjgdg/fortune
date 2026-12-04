// Custom UI entry. Plain DOM on purpose: no reconciler to misconfigure, so if the iframe
// loads at all the panel renders. Data comes from the `precedentPanel` resolver.

import { invoke, view } from "@forge/bridge";

const root = document.getElementById("root");

// Sent to the resolver, which honours it. The UI needs the number itself so the loading state
// can name the budget being spent instead of showing an unlabelled spinner: a resolver is one
// round trip, so there is no way to report real counts until it returns.
const SCAN_LIMIT = 30;

function h(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function link(href, className, text) {
  const a = h("a", className, text);
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  return a;
}

function button(className, text) {
  const b = h("button", className, text);
  b.type = "button";
  return b;
}

function renderMessage(text, isError) {
  root.replaceChildren(h("p", isError ? "err" : "note", text));
}

/**
 * Shown while the resolver mines the repository. Three ghosts plus a live seconds counter:
 * the counter is the only honest progress signal available, and it also makes a slow scan
 * legible as slow rather than as broken.
 */
function renderSkeleton() {
  const status = h("p", "scan");
  const started = Date.now();
  const tick = () => {
    const secs = Math.round((Date.now() - started) / 1000);
    status.textContent =
      `Scanning up to ${SCAN_LIMIT} merged pull requests and their review comments… ${secs}s`;
  };
  tick();
  const timer = setInterval(tick, 1000);

  const frag = document.createDocumentFragment();
  frag.append(h("h2", "", "Already raised here"));
  frag.append(status);

  const ghost = h("div", "skeleton");
  for (let i = 0; i < 3; i++) {
    const item = h("div", "item");
    item.append(h("div", "ghost ghost-chip"));
    item.append(h("div", "ghost ghost-line"));
    item.append(h("div", "ghost ghost-line short"));
    ghost.append(item);
  }
  frag.append(ghost);
  root.replaceChildren(frag);

  return () => clearInterval(timer);
}

function refList(prIds, prUrlBase, prCount) {
  const refs = h("span", "refs");
  prIds.forEach((id, i) => {
    if (i) refs.append(document.createTextNode(", "));
    refs.append(link(`${prUrlBase}${id}`, "ref", `#${id}`));
  });
  const hidden = prCount - prIds.length;
  if (hidden > 0) refs.append(document.createTextNode(` +${hidden}`));
  return refs;
}

/**
 * One finding. The cited PRs are links, and the quotes behind them expand in place: the whole
 * claim of this app is "checkable", which is worthless if checking it means opening a new tab
 * per reference and hunting for the comment.
 */
function findingNode(finding, { prUrlBase, open, feedback }) {
  const item = h("div", "item");

  const row = h("div", "row");
  row.append(
    h(
      "span",
      finding.severity === "blocking" ? "chip chip-blocking" : "chip",
      finding.category,
    ),
  );
  const plural = finding.prCount === 1 ? "pull request" : "pull requests";
  row.append(h("span", "meta", `raised on ${finding.prCount} ${plural}`));
  if (finding.prIds && finding.prIds.length) {
    row.append(refList(finding.prIds, prUrlBase, finding.prCount));
  }
  item.append(row);

  item.append(h("p", "objection", finding.objection));

  if (finding.check) {
    item.append(h("div", "check", `Check: ${finding.check}`));
  }

  const quotes = finding.quotes || [];
  if (quotes.length) {
    const det = document.createElement("details");
    det.className = "evidence";
    if (open) det.open = true;

    const summary = document.createElement("summary");
    summary.textContent =
      quotes.length === 1 ? "The comment" : `The ${quotes.length} comments`;
    det.append(summary);

    if (finding.term) {
      det.append(h("div", "term", `Shared term: “${finding.term}”`));
    }

    for (const quote of quotes) {
      const block = h("blockquote", "quote");
      block.append(h("p", "quote-text", quote.text));
      const by = h("div", "quote-meta");
      by.append(link(`${prUrlBase}${quote.prId}`, "ref", `#${quote.prId}`));
      by.append(document.createTextNode(` · ${quote.on}`));
      block.append(by);
      det.append(block);
    }
    item.append(det);
  }

  if (finding.signature && feedback) {
    item.append(feedbackControl(item, finding, feedback));
  }

  return item;
}

/**
 * "Not applicable here" — the one place the panel learns something instead of reporting it.
 * Kept next to the finding rather than in a menu: the moment a reviewer decides the objection
 * does not apply is the only moment the judgement is cheap to record.
 */
function feedbackControl(item, finding, feedback) {
  const acts = h("div", "acts");
  const btn = button("act", "Not applicable here");
  acts.append(btn);
  const err = h("span", "act-err");
  acts.append(err);

  btn.addEventListener("click", async () => {
    btn.disabled = true;
    btn.textContent = "Recording…";
    try {
      const res = await feedback.dismiss(finding.signature);
      // Check the action, not just ok: a panel render also returns ok, and "the resolver ran"
      // must never be mistaken for "the dismissal was stored" — that is precisely how this
      // button lied the first time it shipped.
      if (!res?.ok || res.action !== "dismiss") {
        throw new Error(res?.error || "Could not record that.");
      }
      const children = [...item.childNodes];
      const note = h("div", "acts");
      note.append(h("span", "act-done", "Marked not applicable — it will not be shown again."));
      const undo = button("act act-link", "Undo");
      undo.addEventListener("click", async () => {
        undo.disabled = true;
        const back = await feedback.restore(finding.signature).catch(() => null);
        if (back?.ok && back.action === "restore") item.replaceChildren(...children);
        else undo.disabled = false;
      });
      note.append(undo);
      item.replaceChildren(note);
    } catch (e) {
      btn.disabled = false;
      btn.textContent = "Not applicable here";
      err.textContent = e.message || String(e);
    }
  });

  return acts;
}

/** Findings this repository already dismissed, kept visible so "hidden" never means "missed". */
function dismissedBlock(list, feedback) {
  const det = document.createElement("details");
  det.className = "hidden";

  const summary = document.createElement("summary");
  const label = () =>
    `${list.length} finding${list.length === 1 ? "" : "s"} you marked not applicable`;
  summary.textContent = label();
  det.append(summary);

  let remaining = list.length;
  for (const finding of list) {
    const row = h("div", "hidden-row");
    row.append(h("p", "objection", finding.objection));
    const meta = h("div", "quote-meta");
    meta.append(document.createTextNode(`marked not applicable ${finding.dismissedOn}`));
    row.append(meta);

    const undo = button("act act-link", "Bring it back");
    undo.addEventListener("click", async () => {
      undo.disabled = true;
      const res = await feedback.restore(finding.signature).catch(() => null);
      if (!res?.ok || res.action !== "restore") {
        undo.disabled = false;
        return;
      }
      row.remove();
      remaining -= 1;
      if (remaining <= 0) det.remove();
      else summary.textContent = `${remaining} finding${remaining === 1 ? "" : "s"} you marked not applicable`;
    });
    row.append(undo);
    det.append(row);
  }

  return det;
}

async function main() {
  let context;
  try {
    context = await view.getContext();
  } catch (err) {
    renderMessage(
      `Could not read the page context: ${err.message || err}`,
      true,
    );
    return;
  }

  const ext = context?.extension ?? context ?? {};
  const repositoryUuid = ext.repository?.uuid ?? context?.repository?.uuid;
  const pullRequestId = ext.pullRequest?.id ?? context?.pullRequest?.id;

  if (!repositoryUuid || !pullRequestId) {
    // A blank panel hides the reason. Print what the page actually handed us, so the
    // shape can be read off the running app instead of guessed at from the docs.
    const raw = JSON.stringify(context) || String(context);
    renderMessage(
      `No repository or pull request in context. Context: ${raw.slice(0, 800)}`,
      true,
    );
    return;
  }

  // Both calls go to the module's own resolver, which is the one function the iframe is known
  // to reach — the panel itself renders through it. A separate function key was tried first and
  // never arrived, so the button reported success while nothing was stored.
  const feedback = {
    dismiss: (signature) =>
      invoke("precedentPanel", {
        repositoryUuid,
        pullRequestId,
        signature,
        action: "dismiss",
      }),
    restore: (signature) =>
      invoke("precedentPanel", {
        repositoryUuid,
        pullRequestId,
        signature,
        action: "restore",
      }),
  };

  const stopSkeleton = renderSkeleton();

  let data;
  try {
    data = await invoke("precedentPanel", {
      repositoryUuid,
      pullRequestId,
      scanLimit: SCAN_LIMIT,
    });
  } catch (err) {
    stopSkeleton();
    renderMessage(`Could not build the brief: ${err.message || err}`, true);
    return;
  }
  stopSkeleton();

  if (!data || !data.ok) {
    renderMessage(data?.error || "Could not build the brief.", true);
    return;
  }

  const { findings, dismissed, stats, changedPaths, prUrlBase } = data;

  if (!findings.length) {
    const frag = document.createDocumentFragment();
    frag.append(
      h(
        "p",
        "note",
        dismissed && dismissed.length
          ? `Every repeatable objection about this area has been marked not applicable. ` +
              `Read ${stats.pullRequestsScanned} merged pull requests and ${stats.commentsUsed} review comments ` +
              `touching ${changedPaths.length} path${changedPaths.length === 1 ? "" : "s"}.`
          : `Read ${stats.pullRequestsScanned} merged pull requests and ${stats.commentsUsed} review comments ` +
              `touching ${changedPaths.length} path${changedPaths.length === 1 ? "" : "s"}. ` +
              "Nobody has raised a repeatable objection about this area before.",
      ),
    );
    if (dismissed && dismissed.length) {
      const block = dismissedBlock(dismissed, feedback);
      block.open = true;
      frag.append(block);
    }
    root.replaceChildren(frag);
    return;
  }

  const frag = document.createDocumentFragment();
  frag.append(h("h2", "", "Already raised here"));
  frag.append(
    h(
      "p",
      "lede",
      findings.length === 1
        ? "A reviewer has raised this on this area before."
        : "Reviewers have raised these on this area before.",
    ),
  );
  findings.forEach((finding, i) =>
    frag.append(
      findingNode(finding, { prUrlBase, open: i === 0, feedback }),
    ),
  );
  if (dismissed && dismissed.length) {
    frag.append(dismissedBlock(dismissed, feedback));
  }
  frag.append(
    h(
      "p",
      "foot",
      `${stats.pullRequestsScanned} merged pull requests · ${stats.commentsUsed} review comments · ` +
        `${stats.pullRequestsWithReviewHistory} with review history`,
    ),
  );
  root.replaceChildren(frag);
}

main();
