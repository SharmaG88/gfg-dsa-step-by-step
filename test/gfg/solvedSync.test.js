"use strict";
const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { vscode, out } = require("./support");
const { test, tempDir } = require("../support/harness");
const { hasSolvedImplementation, syncSolvedProblems } = out("progress/solvedSync.js");
const { ProgressStore } = out("progress/progressStore.js");

test("hasSolvedImplementation ignores empty skeletons and detects real code", () => {
  const emptyCpp = `//{ Driver Code Starts\n#include <bits/stdc++.h>\nusing namespace std;\n// } Driver Code Ends\nclass Solution { public: int solve(int n) { // code here\n } };\nint main() { int t; cin >> t; }`;
  assert.strictEqual(hasSolvedImplementation(emptyCpp, "cpp"), false);

  const blankStub = `// Add your solution inside the class below.\nclass Solution {\n  public:\n    // Implement the method described in the problem statement.\n};\n`;
  assert.strictEqual(hasSolvedImplementation(blankStub, "cpp"), false);

  const solvedCpp = `//{ Driver Code Starts\n#include <bits/stdc++.h>\n// } Driver Code Ends\nclass Solution { public: int solve(int n) { return n * 2; } };\nint main() {}`;
  assert.strictEqual(hasSolvedImplementation(solvedCpp, "cpp"), true);

  const emptyPy = `class Solution:\n    def solve(self, n):\n        pass\n`;
  assert.strictEqual(hasSolvedImplementation(emptyPy, "python"), false);

  const solvedPy = `class Solution:\n    def solve(self, n):\n        return n + 1\n`;
  assert.strictEqual(hasSolvedImplementation(solvedPy, "python"), true);
});

test("syncSolvedProblems compares all loaded problems against local files, TUF progress, and LeetCode ACs", async () => {
  const ws = tempDir("ws");
  const gsBase = tempDir("gs");
  const gfgGs = path.join(gsBase, "sharmag88.gfg-dsa-step-by-step");
  const tufGs = path.join(gsBase, "sharmag88.tuf-striver-dsa");
  fs.mkdirSync(gfgGs, { recursive: true });
  fs.mkdirSync(tufGs, { recursive: true });

  // Local GfG folder: one solved, one empty skeleton
  fs.mkdirSync(path.join(ws, "gfg-solutions", "check-for-power"), { recursive: true });
  fs.writeFileSync(
    path.join(ws, "gfg-solutions", "check-for-power", "check-for-power.cpp"),
    "class Solution { public: bool isPower(int x, int y) { return x == y; } };\n"
  );
  fs.mkdirSync(path.join(ws, "gfg-solutions", "empty-prob"), { recursive: true });
  fs.writeFileSync(
    path.join(ws, "gfg-solutions", "empty-prob", "empty-prob.cpp"),
    "class Solution { public: int fn(int x) { // code here\n } };\n"
  );

  // TUF progress solved
  fs.writeFileSync(
    path.join(tufGs, "tuf-striver-progress.json"),
    JSON.stringify({ statuses: { "bubble-sort": "solved" } })
  );

  const ctx = vscode.makeContext(gfgGs);
  const progress = new ProgressStore(ctx);
  await progress.load();

  const cache = {
    cache: {
      problemsByTopic: {
        Maths: {
          items: [
            { id: "check-if-a-number-is-power-of-another-number5442", title: "Check for Power" },
            { id: "empty-prob", title: "Empty Prob" }
          ]
        },
        Sorting: {
          items: [
            { id: "bubble-sort", title: "Bubble Sort" },
            { id: "rotate-array-by-n-elements-1587115621", title: "Rotate Array" }
          ]
        }
      },
      problemDetails: {}
    }
  };

  let refreshed = false;
  const res = await syncSolvedProblems(
    { context: ctx, cache, progress, tree: { refresh: () => { refreshed = true; } } },
    {
      workspaceRoot: ws,
      globalStorageDir: gfgGs,
      fetchLeetCodeAcSlugs: async () => new Set(["rotate-array"]),
      fetchGfgProfileSolvedIds: async () => new Set()
    }
  );

  assert.strictEqual(res.checkedCount, 4);
  assert.strictEqual(res.newlyMarkedCount, 3);
  assert.strictEqual(progress.getStatus("check-if-a-number-is-power-of-another-number5442"), "solved");
  assert.strictEqual(progress.getStatus("bubble-sort"), "solved");
  assert.strictEqual(progress.getStatus("rotate-array-by-n-elements-1587115621"), "solved");
  assert.strictEqual(progress.getStatus("empty-prob"), "unsolved");
  assert.strictEqual(refreshed, true);
});

test("findTufMatch resolves TUF link when problem exists on TUF and returns null otherwise", () => {
  const { findTufMatch } = out("runner/leetcodeMapper.js");
  const tufHit = findTufMatch({ id: "bubble-sort", title: "Bubble Sort", url: "https://www.geeksforgeeks.org/problems/bubble-sort/1" });
  assert.ok(tufHit && /takeuforward\.org/i.test(tufHit.url));
  const gfgOnly = findTufMatch({ id: "cube-root-of-a-number0915", title: "Cube Root of a Number", url: "https://www.geeksforgeeks.org/problems/cube-root-of-a-number0915/1" });
  assert.strictEqual(gfgOnly, null);
});
