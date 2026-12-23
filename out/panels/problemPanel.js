"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ProblemPanelManager = void 0;
const vscode = require("vscode");
const crypto = require("crypto");
const { renderTestCases, scriptJson } = require("../practice/testCaseUi");
const leetcodeMapper_1 = require("../runner/leetcodeMapper");
/**
 * Keeps at most one Webview panel open per problem id, and lets the rest
 * of the extension push run results into an already-open panel instead
 * of tearing it down and rebuilding it (which would lose scroll position).
 *
 * `stateProvider(problem, language)` supplies what the panel can't know by
 * itself: status, favourite, time spent, saved test cases, language list.
 */
class ProblemPanelManager {
    constructor(extensionUri) {
        this.extensionUri = extensionUri;
        this.panels = new Map();
        this.stateProvider = null;
    }
    show(problem, language, onAction) {
        const existing = this.panels.get(problem.id);
        if (existing) {
            existing.problem = problem;
            existing.language = language;
            existing.onAction = onAction;
            existing.panel.title = problem.title;
            existing.panel.reveal(vscode.ViewColumn.Beside, true);
            existing.panel.webview.html = this.renderHtml(existing.panel.webview, problem, language);
            return;
        }
        const panel = vscode.window.createWebviewPanel('gfgProblem', problem.title, { viewColumn: vscode.ViewColumn.Beside, preserveFocus: true }, { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: [this.extensionUri] });
        const entry = { panel, problem, language, onAction };
        panel.webview.html = this.renderHtml(panel.webview, problem, language);
        panel.webview.onDidReceiveMessage((msg) => {
            if (!msg || typeof msg.type !== 'string')
                return;
            const simple = ['run', 'openInBrowser', 'markSolved', 'markUnsolved'];
            if (simple.includes(msg.type)) {
                entry.onAction(msg.type);
            }
            else {
                entry.onAction(msg);
            }
        });
        panel.onDidDispose(() => this.panels.delete(problem.id));
        this.panels.set(problem.id, entry);
    }
    isOpen(problemId) {
        return this.panels.has(problemId);
    }
    post(problemId, message) {
        const entry = this.panels.get(problemId);
        if (entry) {
            void entry.panel.webview.postMessage(message);
        }
    }
    /** Results for all cases, in case order (used by the editor Run button / keybinding). */
    postRunResult(problemId, report, indices) {
        this.post(problemId, { type: 'cases:result', report, indices });
    }
    postRunning(problemId, indices) {
        this.post(problemId, { type: 'cases:running', indices });
    }
    postState(problemId, state) {
        this.post(problemId, { type: 'state', ...state });
    }
    /** Timer tick for whichever panel shows the active problem. */
    postTick(snapshot) {
        if (snapshot?.previousId) {
            // the clock moved to another problem: this panel's badge stops
            this.post(snapshot.previousId, { type: 'tick', seconds: snapshot.previousSeconds, running: false, timerEnabled: snapshot.timerEnabled });
        }
        if (!snapshot || !snapshot.activeId)
            return;
        this.post(snapshot.activeId, { type: 'tick', seconds: snapshot.seconds, running: snapshot.running, timerEnabled: snapshot.timerEnabled });
    }
    renderHtml(webview, problem, language) {
        const nonce = crypto.randomBytes(16).toString('hex');
        const state = (this.stateProvider ? this.stateProvider(problem, language) : null) || {};
        const status = state.status || 'unsolved';
        const languages = Array.isArray(state.languages) && state.languages.length ? state.languages : [{ id: language, label: language }];
        const testCases = renderTestCases({ cases: state.cases || [], labels: state.labels || null, hints: state.hints || {} });
        const difficulty = String(problem.difficulty || 'Easy');
        const tags = Array.isArray(problem.tags) ? problem.tags : [];
        const samples = Array.isArray(problem.samples) ? problem.samples : [];
        const description = String(problem.descriptionHtml || '');
        const fromApi = Boolean(problem.apiVersion);
        const showConstraints = problem.constraints && !/constraints?\s*:?/i.test(description.replace(/<[^>]+>/g, ' '));
        const lcMatch = (0, leetcodeMapper_1.findLeetCodeMatch)(problem);
        const lcBadgeHtml = lcMatch
            ? `<a class="badge" href="${escapeHtml(lcMatch.url)}" style="text-decoration:none;">LeetCode ${lcMatch.id ? '#' + escapeHtml(lcMatch.id) + ': ' : ''}${escapeHtml(lcMatch.title)} ↗</a>`
            : '';
        const samplesHtml = samples
            .map((s, i) => `
        <div class="sample">
          <div class="sample-title">Example ${i + 1}</div>
          <pre><strong>Input:</strong>\n${escapeHtml(s.input)}</pre>
          <pre><strong>Output:</strong>\n${escapeHtml(s.output)}</pre>
          ${s.explanation ? `<pre><strong>Explanation:</strong>\n${escapeHtml(s.explanation)}</pre>` : ''}
        </div>`)
            .join('');
        const languageOptions = languages
            .map((l) => `<option value="${escapeHtml(l.id)}"${l.id === language ? ' selected' : ''}>${escapeHtml(l.label)}</option>`)
            .join('');
        const init = {
            status,
            favorite: Boolean(state.favorite),
            seconds: Number(state.seconds) || 0,
            running: Boolean(state.timerRunning),
            timerEnabled: state.timerEnabled !== false
        };
        return /* html */ `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: data: ${webview.cspSource}; style-src 'unsafe-inline' ${webview.cspSource}; script-src 'nonce-${nonce}';" />
<style>
  :root {
    --accent: #26a6a1;
    --accent-soft: color-mix(in srgb, var(--accent) 16%, transparent);
    --panel: var(--vscode-editorWidget-background, #171b22);
    --panel-border: var(--vscode-editorWidget-border, #303844);
    --tc-border: var(--panel-border);
    --muted: var(--vscode-descriptionForeground, #9da7b3);
  }
  body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); max-width: 980px; margin: 0 auto; padding: 28px 28px 48px; line-height: 1.6; }
  .title-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; border-bottom: 1px solid var(--panel-border); margin: 0 0 14px; padding-bottom: 14px; }
  h1 { font-size: 1.55em; line-height: 1.25; margin: 0; color: var(--vscode-editor-foreground, var(--vscode-foreground)); }
  h1::before { content: ''; display: block; width: 42px; height: 4px; margin-bottom: 12px; border-radius: 2px; background: var(--accent); }
  h3 { color: var(--vscode-textLink-foreground, var(--accent)); font-size: 1em; letter-spacing: .02em; margin: 24px 0 8px; }
  a { color: var(--vscode-textLink-foreground, #4ec9b0); }
  .star { background: transparent; border: 1px solid transparent; color: var(--muted); font-size: 1.5em; line-height: 1; padding: 2px 6px; margin-top: 14px; cursor: pointer; border-radius: 4px; }
  .star:hover { background: var(--accent-soft); }
  .star.on { color: #e3b341; }
  .meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
  .badge { display:inline-block; padding: 3px 10px; border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent); border-radius: 999px; font-size: 0.78em; background: var(--accent-soft); color: var(--vscode-foreground); }
  .badge.difficulty-easy, .badge.difficulty-basic, .badge.difficulty-school { border-color: #4caf50; background: color-mix(in srgb, #4caf50 18%, transparent); color: #8fda92; }
  .badge.difficulty-medium { border-color: #d6a72c; background: color-mix(in srgb, #d6a72c 18%, transparent); color: #f0ca62; }
  .badge.difficulty-hard { border-color: #e05252; background: color-mix(in srgb, #e05252 18%, transparent); color: #ff9292; }
  .badge.status-solved { border-color: #4caf50; color: #8fda92; }
  .badge.timer { cursor: pointer; font-family: var(--vscode-editor-font-family, monospace); }
  .badge.timer.paused { opacity: .6; }
  select { background: var(--vscode-dropdown-background, #11151b); color: var(--vscode-dropdown-foreground, var(--vscode-foreground)); border: 1px solid var(--vscode-dropdown-border, var(--panel-border)); border-radius: 3px; padding: 3px 6px; font-size: .82em; }
  .tags { margin: 8px 0 22px; color: var(--muted); }
  .tag { font-size: 0.8em; margin-right: 10px; color: var(--vscode-textLink-foreground, #4ec9b0); }
  .statement img { max-width: 100%; height: auto; }
  .actions { display:flex; flex-wrap:wrap; gap: 9px; margin: 28px 0 20px; padding: 14px 0; border-top: 1px solid var(--panel-border); border-bottom: 1px solid var(--panel-border); }
  button { background: var(--accent); color: #081414; border: 1px solid var(--accent); font-weight: 600; padding: 7px 14px; border-radius: 3px; cursor: pointer; transition: background .15s ease, transform .15s ease; }
  button:hover { background: color-mix(in srgb, var(--accent) 82%, white); }
  button:active { transform: translateY(1px); }
  button:disabled { opacity: .55; cursor: default; }
  button.secondary { background: transparent; color: var(--vscode-button-secondaryForeground, var(--vscode-foreground)); border-color: var(--panel-border); }
  button.secondary:hover { background: var(--accent-soft); border-color: var(--accent); }
  .sample { background: var(--panel); border: 1px solid var(--panel-border); border-left: 3px solid var(--accent); border-radius: 4px; padding: 12px 15px; margin-bottom: 12px; }
  .sample-title { color: var(--accent); font-weight: 600; margin-bottom: 8px; }
  pre { white-space: pre-wrap; word-break: break-word; margin: 6px 0; padding: 9px 11px; border-radius: 3px; background: var(--vscode-textCodeBlock-background, #11151b); color: var(--vscode-textPreformat-foreground, var(--vscode-foreground)); font-family: var(--vscode-editor-font-family, monospace); font-size: .92em; }
  .format-note { font-size: .85em; color: var(--muted); }
  [hidden] { display: none !important; }
  ${testCases.css}
</style>
</head>
<body>
  <div class="title-row">
    <h1>${escapeHtml(problem.title)}</h1>
    <button id="starBtn" class="star" type="button" title="Add to favourites" aria-label="Toggle favourite">☆</button>
  </div>
  <div class="meta">
    <span class="badge difficulty difficulty-${escapeHtml(difficulty.toLowerCase())}">${escapeHtml(difficulty)}</span>
    <span class="badge" id="statusBadge"></span>
    <span class="badge timer" id="timerBadge" title="Time spent on this problem. Click to pause or resume." hidden></span>
    ${lcBadgeHtml}
    <select id="languageSelect" title="Language for this problem" aria-label="Language">${languageOptions}</select>
  </div>
  <div class="tags">${tags.map((t) => `<span class="tag">#${escapeHtml(t)}</span>`).join('')}</div>

  <div class="statement">${description || '<em>No description could be loaded for this problem. Use the browser button below to read it on GfG.</em>'}</div>

  ${showConstraints ? `<h3>Constraints</h3><pre>${escapeHtml(problem.constraints)}</pre>` : ''}
  ${problem.expectedTimeComplexity || problem.expectedAuxiliarySpace
            ? `<h3>Expected Complexity</h3><pre>${escapeHtml(problem.expectedTimeComplexity ?? '')}${problem.expectedAuxiliarySpace ? '\n' + escapeHtml(problem.expectedAuxiliarySpace) : ''}</pre>`
            : ''}

  ${!fromApi && samples.length ? `<h3>Examples</h3>${samplesHtml}` : ''}

  <div class="actions">
    <button id="runBtn" type="button">▶ Run all test cases</button>
    <button id="openBtn" class="secondary" type="button" title="Opens the problem in the practice browser with your code already in the editor">↗ Open on GfG with my code pasted</button>
    ${lcMatch ? '<button id="openLcBtn" class="secondary" type="button" title="Opens the matching LeetCode problem in the browser with your code copied and auto-pasted">↗ Open on LeetCode with my code pasted</button>' : ''}
    <button id="solvedBtn" class="secondary" type="button"></button>
    <button id="sessionBtn" class="secondary" type="button" title="Timed practice session: N problems in M minutes">◎ Session</button>
  </div>

  ${testCases.html}
  ${problem.customInputFormatHtml ? `<details class="format-note"><summary>Raw input format for this problem</summary>${problem.customInputFormatHtml}</details>` : ''}

<script nonce="${nonce}">
  const vscode = acquireVsCodeApi();
  const view = ${scriptJson(init)};
  const $ = (id) => document.getElementById(id);
  function clock(total) {
    const s = Math.max(0, Math.floor(total || 0));
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0');
    return h > 0 ? h + ':' + mm + ':' + ss : mm + ':' + ss;
  }
  function paint() {
    const solved = view.status === 'solved';
    $('statusBadge').textContent = solved ? 'Solved' : view.status === 'attempted' ? 'Attempted' : 'Unsolved';
    $('statusBadge').className = 'badge' + (solved ? ' status-solved' : '');
    $('solvedBtn').textContent = solved ? '↶ Mark as unsolved' : '✓ Mark as solved';
    $('starBtn').textContent = view.favorite ? '★' : '☆';
    $('starBtn').className = 'star' + (view.favorite ? ' on' : '');
    $('starBtn').title = view.favorite ? 'Remove from favourites' : 'Add to favourites';
    const timer = $('timerBadge');
    timer.hidden = !view.timerEnabled;
    timer.textContent = (view.running ? '⏱ ' : '⏸ ') + clock(view.seconds);
    timer.className = 'badge timer' + (view.running ? '' : ' paused');
  }
  // Runs what is in the boxes right now (an edit may not have been saved yet).
  $('runBtn').addEventListener('click', () => (window.dsaTestCases ? window.dsaTestCases.runAll() : vscode.postMessage({ type: 'run' })));
  $('openBtn').addEventListener('click', () => vscode.postMessage({ type: 'openInBrowser' }));
  $('openLcBtn')?.addEventListener('click', () => vscode.postMessage({ type: 'openOnLeetCode' }));
  $('solvedBtn').addEventListener('click', () => vscode.postMessage({ type: view.status === 'solved' ? 'markUnsolved' : 'markSolved' }));
  $('starBtn').addEventListener('click', () => vscode.postMessage({ type: 'toggleFavorite' }));
  $('timerBadge').addEventListener('click', () => vscode.postMessage({ type: 'toggleTimer' }));
  $('sessionBtn').addEventListener('click', () => vscode.postMessage({ type: 'sessionMenu' }));
  $('languageSelect').addEventListener('change', (e) => vscode.postMessage({ type: 'pickLanguage', language: e.target.value }));
  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg) return;
    if (msg.type === 'state') {
      if (msg.status !== undefined) view.status = msg.status;
      if (msg.favorite !== undefined) view.favorite = msg.favorite;
      paint();
    } else if (msg.type === 'tick') {
      view.seconds = msg.seconds; view.running = msg.running; view.timerEnabled = msg.timerEnabled !== false;
      paint();
    }
  });
  paint();
  ${testCases.script}
</script>
</body>
</html>`;
    }
}
exports.ProblemPanelManager = ProblemPanelManager;
function escapeHtml(text) {
    return String(text ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}
