// Custom UI entry. Plain DOM on purpose: no reconciler to misconfigure, so if the iframe
// loads at all the panel renders. Data comes from the `panelData` resolver.

import { invoke, view } from "@forge/bridge";

const root = document.getElementById("root");

function h(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function renderMessage(text, isError) {
  root.replaceChildren(h("p", isError ? "err" : "note", text));
}

function findingNode(finding) {
  const item = h("div", "item");

  const row = h("div", "row");
  const chipClass = finding.severity === "blocking" ? "chip chip-blocking" : "chip";
  row.append(h("span", chipClass, finding.category));
  const plural = finding.prCount === 1 ? "pull request" : "pull requests";
  const refs =
    finding.prIds && finding.prIds.length
      ? ` · #${finding.prIds.join(", #")}`
      : "";
  row.append(
    h("span", "meta", `raised on ${finding.prCount} ${plural}${refs}`),
  );
  item.append(row);

  item.append(h("p", "objection", finding.objection));

  if (finding.check) {
    item.append(h("div", "check", `Check: ${finding.check}`));
  }
  return item;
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

  let data;
  try {
    data = await invoke("precedentPanel", { repositoryUuid, pullRequestId });
  } catch (err) {
    renderMessage(`Could not build the brief: ${err.message || err}`, true);
    return;
  }

  if (!data || !data.ok) {
    renderMessage(data?.error || "Could not build the brief.", true);
    return;
  }

  const { findings, stats, changedPaths } = data;

  if (!findings.length) {
    renderMessage(
      `Read ${stats.pullRequestsScanned} merged pull requests and ${stats.commentsUsed} review comments ` +
        `touching ${changedPaths.length} path${changedPaths.length === 1 ? "" : "s"}. ` +
        "Nobody has raised a repeatable objection about this area before.",
    );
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
  for (const finding of findings) frag.append(findingNode(finding));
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
