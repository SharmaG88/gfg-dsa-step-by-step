"use strict";
/** The whole extension, activated once under the fake API with made-up problems served through fetch. */
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { vscode, detailOf, summaryOf, solvedTemplate, solve, serveFixtures, startExtension, out, PROBLEMS } = require("./support");
const { ROOT, manifest, test, knownBug, skipIfMissing, wait, waitFor } = require("../support/harness");
const { decodePayload } = out("practice/browserHelper.js");

const { contributes } = manifest;
const contributed = contributes.commands.map((c) => c.command);
const state = vscode.__state;

const LEGACY_FILE = `#include <bits/stdc++.h>\nusing namespace std;\n\n${solve(PROBLEMS.countBelow, "cpp", "int n = 0; for (int x : arr) n += x < limit; return n;")}\n
int main() {\n    int t; cin >> t; cin.ignore();\n    while (t--) {\n        int limit; cin >> limit; cin.ignore();\n        string s; getline(cin, s); stringstream in(s);
        vector<int> arr; for (int x; in >> x;) arr.push_back(x);\n        cout << Solution().solve(limit, arr) << endl;\n    }\n}\n`;
const LEGACY_PATH = "gfg/Searching/Hard/count-below-limit-9002/count-below-limit-9002.cpp";

/** Details as version 1.1.0 cached them: no apiVersion, samples in display form, C++ only. */
function oldDetail(fixture, over) {
  const { id, title, url, descriptionHtml, samples, starterCode, testHarness } = detailOf(fixture);
  return {
    id, title, url, descriptionHtml, difficulty: "Easy", tags: [], starterCode: { cpp: starterCode.cpp || "" },
    testHarness: { cpp: testHarness.cpp }, samples: samples.map(({ input, output }) => ({ input, output })), fetchedAt: 1, ...over
  };
}

let app;
let requests;

test("activation: status bar, tree and progress from storage", async () => {
  requests = serveFixtures();
  app = await startExtension({
    topics: {
      Mathematics: [PROBLEMS.scaledSum, PROBLEMS.noExamples, PROBLEMS.singleRun].map((p) => summaryOf(p)),
      Searching: [summaryOf(PROBLEMS.countBelow, { tags: ["Searching"] })]
    },
    details: [
      oldDetail(PROBLEMS.countBelow, { tags: ["Searching"], difficulty: "Hard", url: "https://www.geeksforgeeks.org/problems/count-below-limit-9002/0" }),
      oldDetail(PROBLEMS.singleRun, { tags: ["Mathematics"] })
    ],
    progress: { "earlier-problem": { problemId: "earlier-problem", status: "solved" } },
    files: { [LEGACY_PATH]: LEGACY_FILE, "notes.md": "notes" }
  });
  assert.ok(state.statusItems.some((item) => /1 solved/.test(item.text)));
  assert.deepStrictEqual(requests, [], "activation does not use the network");
  assert.deepStrictEqual(state.messages, [], "nothing to complain about");
});

test("commands: contributed = registered, and menus and keybindings only use contributed ones", () => {
  const registered = [...state.commands.keys()].filter((id) => id.startsWith("gfgPractice."));
  assert.deepStrictEqual(registered.sort(), [...contributed].sort());
  const used = [...Object.values(contributes.menus).flat(), ...contributes.keybindings].map((entry) => entry.command);
  assert.deepStrictEqual(used.filter((id) => !contributed.includes(id)), []);
});

test("settings: every key the code reads is declared, and every declared key is read", () => {
  const sourcesIn = (dir) =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) return sourcesIn(full);
      return entry.name.endsWith(".js") ? [full] : [];
    });
  const read = new Set();
  for (const file of sourcesIn(path.join(ROOT, "out"))) {
    const source = fs.readFileSync(file, "utf8");
    const calls = source.matchAll(/(?:getConfiguration\([^)]*\)\s*\.get|this\.config)\(\s*['"]([\w.]+)['"]/g);
    for (const [, key] of calls) read.add(`gfgPractice.${key}`);
  }
  assert.deepStrictEqual([...read].sort(), Object.keys(contributes.configuration.properties).sort());
});

test("open: one API request, file from the template, editor, context key, timer and panel", async () => {
  await app.run("openProblem", summaryOf(PROBLEMS.scaledSum));
  assert.strictEqual(requests.length, 1);
  const file = path.join(app.folder, "scaled-sum-9001", "scaled-sum-9001.cpp");
  assert.strictEqual(app.activeFile(), file);
  assert.strictEqual(fs.readFileSync(file, "utf8"), out("runner/solutionFiles.js").buildTemplate(detailOf(PROBLEMS.scaledSum), "cpp"));
  assert.strictEqual(state.contexts["gfgPractice.hasActiveProblem"], true);
  assert.strictEqual(app.tracker.active.id, "scaled-sum-9001");
  assert.ok(app.panel(PROBLEMS.scaledSum));
  await app.run("openProblem", summaryOf(PROBLEMS.scaledSum));
  assert.strictEqual(requests.length, 1, "the second time the cache is used");
});

test("run: all cases pass -> solved, counted in the session, panel told", async () => {
  skipIfMissing("g++");
  app.tracker.startSession(60, 3);
  fs.writeFileSync(app.activeFile(), solvedTemplate(detailOf(PROBLEMS.scaledSum), "cpp", "return a * b + a;"));
  const panel = app.panel(PROBLEMS.scaledSum);
  const { report } = await app.ask(panel, { type: "run" }, "cases:result");
  assert.deepStrictEqual(report.results.map((r) => r.passed), [true, true]);
  const message = await waitFor(() => panel.posted.find((m) => m.type === "state" && m.status === "solved"), "solved state");
  assert.strictEqual(message.favorite, false);
  await waitFor(() => app.tracker.getSession().solved.length === 1, "session count");
  assert.strictEqual(app.readStorage("gfg-practice-progress.json")["scaled-sum-9001"].status, "solved");
  await waitFor(() => state.messages.some((m) => /All 2 case\(s\) passed/.test(m.text)), "success message");
  assert.ok(state.statusItems.some((item) => /2 solved/.test(item.text)));
});

test("passing a problem that was already solved counts in a new session too", async () => {
  skipIfMissing("g++");
  app.tracker.startSession(60, 3);
  await app.run("runSample");
  assert.strictEqual(app.tracker.getSession().solved.length, 1);
});

test("autoMarkSolved off: a pass is only an attempt", async () => {
  skipIfMissing("g++");
  await app.run("markUnsolved");
  assert.strictEqual(app.tracker.getSession().solved.length, 0, "un-marking also leaves the session");
  state.config["gfgPractice.autoMarkSolved"] = false;
  await app.run("runSample");
  delete state.config["gfgPractice.autoMarkSolved"];
  assert.strictEqual(app.readStorage("gfg-practice-progress.json")["scaled-sum-9001"].status, "attempted");
});

test("an old cached detail is upgraded; its first tag, difficulty and URL stay", async () => {
  await app.run("openProblem", summaryOf(PROBLEMS.countBelow, { tags: undefined, url: undefined, difficulty: "Medium" }));
  const detail = app.readStorage("gfg-practice-cache.json").problemDetails["count-below-limit-9002"];
  assert.strictEqual(detail.apiVersion, out("scraper/gfgApi.js").API_DETAIL_VERSION);
  assert.deepStrictEqual(detail.tags, ["Searching", "Arrays"]);
  assert.strictEqual(detail.difficulty, "Hard");
  assert.strictEqual(detail.url, "https://www.geeksforgeeks.org/problems/count-below-limit-9002/0");
  assert.strictEqual(detail.samples[0].stdin, "5\n1 9 3");
});

test("a legacy solution file moves to <folder>/<id>/ unchanged, runs, and is submitted without its main", async () => {
  assert.strictEqual(app.activeFile(), path.join(app.folder, "count-below-limit-9002", "count-below-limit-9002.cpp"));
  assert.ok(!fs.existsSync(path.join(app.folder, "..", LEGACY_PATH)));
  assert.strictEqual(fs.readFileSync(app.activeFile(), "utf8"), LEGACY_FILE);
  state.opened.length = 0;
  await app.run("openInBrowser");
  const { code, lang } = decodePayload(state.opened[0].split("#dsa-paste=")[1]);
  assert.strictEqual(lang, "cpp");
  assert.match(code, /^class Solution/);
  assert.doesNotMatch(code, /int main|#include/);
  assert.strictEqual(state.clipboard, code);
  skipIfMissing("g++");
  const { report } = await app.ask(app.panel(PROBLEMS.countBelow), { type: "run" }, "cases:result");
  assert.deepStrictEqual(report.results.map((r) => r.passed), [true, true]);
  assert.strictEqual(fs.readFileSync(app.activeFile(), "utf8"), LEGACY_FILE);
});

test("the API is unreachable: an old cached detail still opens", async () => {
  const online = global.fetch;
  global.fetch = async () => {
    throw new Error("offline");
  };
  state.messages.length = 0;
  await app.run("openProblem", summaryOf(PROBLEMS.singleRun));
  global.fetch = online;
  assert.ok(app.panel(PROBLEMS.singleRun));
  assert.match(app.activeFile(), /single-run-9008\.cpp$/);
  assert.deepStrictEqual(state.messages.filter((m) => m.kind !== "info"), []);
});

test("the API is unreachable and nothing is cached: an error message, no file", async () => {
  state.messages.length = 0;
  await app.run("openProblem", { id: "unknown-1", title: "Unknown", url: "https://www.geeksforgeeks.org/problems/unknown-1/1" });
  assert.match(state.messages.find((m) => m.kind === "error").text, /could not open "Unknown"[\s\S]*HTTP 404/);
  assert.ok(!app.panel({ results: { problem_name: "Unknown" } }));
});

test("a solution file opened from the explorer is recognised; other files are not and keep the timer", async () => {
  const show = async (file) => vscode.window.showTextDocument(await vscode.workspace.openTextDocument(file));
  await show(path.join(app.folder, "scaled-sum-9001/scaled-sum-9001.cpp"));
  assert.strictEqual(state.contexts["gfgPractice.hasActiveProblem"], true);
  assert.strictEqual(app.tracker.active.id, "scaled-sum-9001");
  await show(path.join(app.folder, "../notes.md"));
  assert.strictEqual(state.contexts["gfgPractice.hasActiveProblem"], false);
  assert.strictEqual(app.tracker.active.id, "scaled-sum-9001");
});

test("from the sidebar, another problem's page opens without the code in the editor", async () => {
  await app.run("openProblem", summaryOf(PROBLEMS.scaledSum));
  state.opened.length = 0;
  state.clipboard = "untouched";
  await app.run("openInBrowser", { problem: summaryOf(PROBLEMS.noExamples) });
  assert.deepStrictEqual(state.opened, ["https://www.geeksforgeeks.org/problems/no-examples-9005/1"]);
  assert.strictEqual(state.clipboard, "untouched");
});

test("panel actions: favourite, session menu, language", async () => {
  const panel = app.panel(PROBLEMS.scaledSum);
  assert.strictEqual((await app.ask(panel, { type: "toggleFavorite" }, "state")).favorite, true);
  panel.__receive({ type: "sessionMenu" });
  assert.ok(state.executed.some((c) => c.id === "gfgPractice.sessionMenu"));
  const cpp = app.activeFile();
  const before = fs.readFileSync(cpp, "utf8");
  panel.__receive({ type: "pickLanguage", language: "java" });
  await waitFor(() => app.activeFile().endsWith("Solution.java"), "the Java file");
  assert.strictEqual(path.dirname(app.activeFile()), path.dirname(cpp));
  assert.strictEqual(fs.readFileSync(cpp, "utf8"), before);
  await waitFor(() => panel.webview.html.includes('<option value="java" selected>'), "panel in Java");
});

test("panel action: the timer badge pauses and resumes the active problem", () => {
  const panel = app.panel(PROBLEMS.scaledSum);
  assert.strictEqual(app.tracker.active.id, "scaled-sum-9001");
  for (const running of [false, true]) {
    panel.__receive({ type: "toggleTimer" });
    assert.strictEqual(app.tracker.isRunning(), running);
    assert.strictEqual(panel.posted.filter((m) => m.type === "tick").pop().running, running, "the panel knows");
  }
});

/** Arguments and canned answers for each command; the check runs right after it. */
const RUNS = {
  refresh: {
    before: () => {
      app.online = global.fetch;
      const page = Array.from({ length: 16 }, (_, i) => `<b>Topic${String.fromCharCode(65 + i)}</b><i>${i + 3} Problems</i>`).join(" | ");
      global.fetch = async () => ({ ok: true, text: async () => page });
    },
    check: () => {
      global.fetch = app.online;
      assert.ok(app.readStorage("gfg-practice-cache.json").topics.items.some((t) => t.name === "TopicA" && t.problemCount === 3));
    }
  },
  syncSolved: {
    check: () => assert.ok(state.messages.some((m) => /checked \d+ problems/.test(m.text)))
  },
  openProblem: { args: () => [summaryOf(PROBLEMS.scaledSum)], check: () => assert.match(app.activeFile(), /scaled-sum-9001/) },
  filterByDifficulty: { pick: (items) => [items[2]], check: () => assert.deepStrictEqual(app.tree.filter.difficulties, ["Easy"]) },
  search: { inputs: ["scaled"], check: () => assert.strictEqual(app.tree.filter.searchText, "scaled") },
  setStatusFilter: { pick: () => "Solved only", check: () => assert.deepStrictEqual(app.tree.filter.status, ["solved"]) },
  clearFilters: { check: () => assert.deepStrictEqual(app.tree.filter, { difficulties: [], tags: [], status: "any", searchText: "" }) },
  runSample: { check: () => assert.ok(app.panel(PROBLEMS.scaledSum).posted.some((m) => m.type === "cases:result")) },
  openInBrowser: { check: () => assert.match(state.opened.pop(), /scaled-sum-9001\/1#dsa-paste=/) },
  openOnLeetCode: {
    args: () => [{ problem: { id: 'trapping-rain-water-1587115621', title: 'Trapping Rain Water', url: 'https://www.geeksforgeeks.org/problems/trapping-rain-water-1587115621/1' } }],
    check: () => assert.strictEqual(state.opened.pop(), 'https://leetcode.com/problems/trapping-rain-water/')
  },
  openOnTuf: {
    args: () => [{ problem: { id: 'trapping-rain-water-1587115621', title: 'Trapping Rain Water', url: 'https://www.geeksforgeeks.org/problems/trapping-rain-water-1587115621/1' } }],
    check: () => assert.match(state.opened.pop(), /^https:\/\/takeuforward\.org\//)
  },
  quickOpenPlatform: {
    args: () => [{ problem: { id: 'trapping-rain-water-1587115621', title: 'Trapping Rain Water', url: 'https://www.geeksforgeeks.org/problems/trapping-rain-water-1587115621/1' } }],
    pick: (items) => items.find((i) => i.label === 'LeetCode'),
    check: () => assert.strictEqual(state.opened.pop(), 'https://leetcode.com/problems/trapping-rain-water/')
  },
  markSolved: { check: () => assert.strictEqual(app.readStorage("gfg-practice-progress.json")["scaled-sum-9001"].status, "solved") },
  markUnsolved: { check: () => assert.strictEqual(app.readStorage("gfg-practice-progress.json")["scaled-sum-9001"].status, "attempted") },
  pickLanguage: { pick: (items) => items.find((i) => i.id === "python"), check: () => assert.match(app.activeFile(), /\.py$/) },
  toggleFavorite: { check: () => assert.ok(!app.readStorage("gfg-practice-progress.json")["scaled-sum-9001"].favorite) },
  addFavorite: { args: () => [{ problem: summaryOf(PROBLEMS.noExamples) }], check: () => assert.ok(app.readStorage("gfg-practice-progress.json")["no-examples-9005"].favorite) },
  removeFavorite: { args: () => [{ problem: summaryOf(PROBLEMS.noExamples) }], check: () => assert.ok(!app.readStorage("gfg-practice-progress.json")["no-examples-9005"].favorite) },
  startSession: { inputs: ["30", "5"], answer: "End and start new", check: () => assert.strictEqual(app.tracker.getSession().target, 5) },
  sessionMenu: { pick: (items) => items.find((i) => i.action === "extend"), check: () => assert.strictEqual(app.tracker.getSession().durationSec, 45 * 60) },
  endSession: { check: () => assert.strictEqual(app.tracker.getSession(), null) },
  timerMenu: { pick: (items) => items.find((i) => i.action === "toggle"), check: () => assert.strictEqual(app.tracker.isRunning(), false) },
  toggleTimer: { check: () => assert.strictEqual(app.tracker.isRunning(), true) },
  resetTimer: { check: () => assert.strictEqual(app.tracker.getSeconds("scaled-sum-9001"), 0) },
  setupBrowserHelper: { check: () => assert.ok(fs.existsSync(path.join(process.env.HOME, ".dsa-practice/browser-helper/content.js"))) }
};

test("the table above covers every contributed command", () => {
  assert.deepStrictEqual(Object.keys(RUNS).map((name) => `gfgPractice.${name}`).sort(), [...contributed].sort());
});

for (const [name, { args = () => [], pick, inputs = [], answer, before, check }] of Object.entries(RUNS)) {
  test(`command ${name} does its job`, async () => {
    if (name === "runSample") skipIfMissing("g++");
    Object.assign(state, { quickPickAnswer: pick, inputAnswers: [...inputs], messageAnswer: answer });
    if (before) before();
    await app.run(name, ...args());
    check();
    Object.assign(state, { quickPickAnswer: undefined, messageAnswer: undefined });
  });
}

test("cancelled pickers and commands without a problem do nothing but explain", async () => {
  await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(path.join(app.folder, "../notes.md")));
  const progress = app.readStorage("gfg-practice-progress.json");
  for (const name of Object.keys(RUNS).filter((n) => n !== "refresh" && n !== "setupBrowserHelper" && n !== "syncSolved")) await app.run(name);
  assert.deepStrictEqual(app.readStorage("gfg-practice-progress.json"), progress);
  assert.strictEqual(app.tracker.getSession(), null);
});

test("refresh without a network falls back to the built-in topic list and says so", async () => {
  const online = global.fetch;
  global.fetch = async () => {
    throw new Error("offline");
  };
  state.messages.length = 0;
  await app.run("refresh");
  global.fetch = online;
  assert.match(state.messages[0].text, /known-good list/);
  assert.ok(app.readStorage("gfg-practice-cache.json").topics.items.length >= 25);
});

test("messages name this extension's own commands", async () => {
  const { ProblemTreeProvider } = out("tree/problemTreeProvider.js");
  const empty = new ProblemTreeProvider({ getTopics: () => null }, { onDidChange() {} });
  const [{ label }] = await empty.getChildren();
  const quoted = /"([^"]+)"/.exec(label)[1];
  assert.ok(contributes.commands.some((c) => c.title === quoted), `no command is called "${quoted}"`);
});

test("deactivation and disposal leave no timer behind", async () => {
  await app.extension.deactivate();
  for (const item of app.context.subscriptions) item.dispose();
  await wait(20);
  assert.strictEqual([...state.commands.keys()].filter((id) => id.startsWith("gfgPractice.")).length, 0);
});
