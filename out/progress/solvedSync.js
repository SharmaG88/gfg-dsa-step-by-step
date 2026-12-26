"use strict";

const fs = require("fs");
const path = require("path");
const https = require("https");
const vscode = require("vscode");
const { blankCommentsAndStrings, extractSubmissionCode } = require("../runner/solutionFiles");
const { findLeetCodeMatch } = require("../runner/leetcodeMapper");

const SOLUTION_EXTS = {
  ".cpp": "cpp",
  ".cc": "cpp",
  ".cxx": "cpp",
  ".c": "c",
  ".py": "python",
  ".java": "java",
  ".js": "javascript",
  ".cs": "csharp"
};

function normKey(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function stripTrailingDigits(slug) {
  return String(slug || "").replace(/(?:--?\d+)+$/, "");
}

function extractClassSolutionBody(code) {
  const m = /\bclass\s+Solution\b[^{]*\{/.exec(code);
  if (!m) return null;
  const start = m.index + m[0].length;
  let depth = 1;
  for (let i = start; i < code.length; i += 1) {
    if (code[i] === "{") depth += 1;
    else if (code[i] === "}") {
      depth -= 1;
      if (depth === 0) return code.slice(start, i);
    }
  }
  return code.slice(start);
}

/**
 * Returns true if the source file contains real implemented solution logic
 * rather than an untouched GfG/LeetCode/TUF starter skeleton (`// code here`).
 */
function hasSolvedImplementation(source, language = "cpp") {
  const raw = String(source || "");
  if (!raw.trim()) return false;

  const strippedDriver = extractSubmissionCode(raw, language);
  const blanked = blankCommentsAndStrings(strippedDriver, language);

  if (language === "python") {
    const bodyLines = blanked
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && l !== "pass" && !l.startsWith("def ") && !l.startsWith("class ") && !l.startsWith("import ") && !l.startsWith("from "));
    return bodyLines.length > 0;
  }

  const classBody = extractClassSolutionBody(blanked);
  if (classBody !== null) {
    // Check that at least one method body inside `class Solution` has non-empty statements.
    const methodBodyRe = /\)\s*(?:const\s*)?\{([\s\S]*)\}/;
    const methodMatch = methodBodyRe.exec(classBody);
    if (!methodMatch) return false;
    const inner = methodMatch[1]
      .replace(/\b(?:public|private|protected)\s*:/g, "")
      .replace(/[{}();,\s]+/g, "");
    return inner.length > 0;
  }

  // Whole-program fallback (e.g. standalone main.cpp): verify statements beyond boilerplate.
  const withoutBoilerplate = blanked
    .split("\n")
    .map((l) => l.trim())
    .filter((l) =>
      l &&
      !/^#include\b/.test(l) &&
      !/^using\s+namespace\s+std\s*;?$/.test(l) &&
      !/^(?:int|signed|void)\s+main\s*\(/.test(l) &&
      !/^ios(?:_base)?::sync_with_stdio/.test(l) &&
      !/^cin\.tie/.test(l) &&
      !/^cout\.tie/.test(l) &&
      !/^return\s+0\s*;?$/.test(l) &&
      !/^[{}();]+$/.test(l)
    );
  return withoutBoilerplate.length > 0;
}

function collectKnownProblems(cache) {
  const byId = new Map();
  const topics = cache.cache?.problemsByTopic || {};
  for (const entry of Object.values(topics)) {
    for (const p of entry?.items || []) {
      if (p && p.id && !byId.has(p.id)) {
        byId.set(p.id, p);
      }
    }
  }
  const details = cache.cache?.problemDetails || {};
  for (const d of Object.values(details)) {
    if (d && d.id && !byId.has(d.id)) {
      byId.set(d.id, d);
    }
  }
  return Array.from(byId.values());
}

function walkSolutionFiles(rootDir, maxDepth = 4) {
  const out = [];
  if (!rootDir || !fs.existsSync(rootDir)) return out;
  const walk = (dir, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of entries) {
      if (ent.name.startsWith(".")) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, depth + 1);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (SOLUTION_EXTS[ext]) {
          out.push({ full, fileName: ent.name, folderName: path.basename(dir), ext });
        }
      }
    }
  };
  walk(rootDir, 0);
  return out;
}

function buildSolvedSignalsFromWorkspace(workspaceRoot, gfgFolderName) {
  const exactIds = new Set();
  const normKeys = new Set();
  const lcSlugs = new Set();

  if (!workspaceRoot || !fs.existsSync(workspaceRoot)) {
    return { exactIds, normKeys, lcSlugs };
  }

  const gfgDir = path.join(workspaceRoot, gfgFolderName || "gfg-solutions");
  for (const f of walkSolutionFiles(gfgDir, 4)) {
    try {
      const code = fs.readFileSync(f.full, "utf8");
      if (!hasSolvedImplementation(code, SOLUTION_EXTS[f.ext])) continue;
      const base = path.basename(f.fileName, f.ext);
      if (f.folderName && f.folderName !== path.basename(gfgDir)) {
        exactIds.add(f.folderName);
        normKeys.add(normKey(f.folderName));
        normKeys.add(normKey(stripTrailingDigits(f.folderName)));
      }
      if (base.toLowerCase() !== "main" && base.toLowerCase() !== "solution") {
        exactIds.add(base);
        normKeys.add(normKey(base));
        normKeys.add(normKey(stripTrailingDigits(base)));
      }
      for (const m of code.matchAll(/geeksforgeeks\.org\/problems\/([a-z0-9-]+)/gi)) {
        exactIds.add(m[1]);
        normKeys.add(normKey(stripTrailingDigits(m[1])));
      }
      for (const m of code.matchAll(/leetcode\.com\/problems\/([a-z0-9-]+)/gi)) {
        lcSlugs.add(m[1].toLowerCase());
      }
    } catch {
      // ignore unreadable file
    }
  }

  const striverDir = path.join(workspaceRoot, "Striver");
  for (const f of walkSolutionFiles(striverDir, 5)) {
    try {
      const code = fs.readFileSync(f.full, "utf8");
      if (!hasSolvedImplementation(code, SOLUTION_EXTS[f.ext])) continue;
      const base = path.basename(f.fileName, f.ext);
      if (base.toLowerCase() !== "main" && base.toLowerCase() !== "solution") {
        exactIds.add(base);
        normKeys.add(normKey(base));
      }
      for (const m of code.matchAll(/geeksforgeeks\.org\/problems\/([a-z0-9-]+)/gi)) {
        exactIds.add(m[1]);
        normKeys.add(normKey(stripTrailingDigits(m[1])));
      }
      for (const m of code.matchAll(/leetcode\.com\/problems\/([a-z0-9-]+)/gi)) {
        lcSlugs.add(m[1].toLowerCase());
      }
    } catch {
      // ignore
    }
  }

  const lcDir = path.join(workspaceRoot, "LeetCode");
  for (const f of walkSolutionFiles(lcDir, 3)) {
    try {
      const code = fs.readFileSync(f.full, "utf8");
      if (!hasSolvedImplementation(code, SOLUTION_EXTS[f.ext])) continue;
      const slugMatch = /^\d{1,5}-([a-z0-9-]+)$/i.exec(f.folderName || "");
      if (slugMatch) lcSlugs.add(slugMatch[1].toLowerCase());
      for (const m of code.matchAll(/leetcode\.com\/problems\/([a-z0-9-]+)/gi)) {
        lcSlugs.add(m[1].toLowerCase());
      }
    } catch {
      // ignore
    }
  }

  return { exactIds, normKeys, lcSlugs };
}

function readTufSolvedIds(globalStorageDir) {
  const exactIds = new Set();
  const normKeys = new Set();
  if (!globalStorageDir) return { exactIds, normKeys };
  try {
    const tufPath = path.join(path.dirname(globalStorageDir), "sharmag88.tuf-striver-dsa", "tuf-striver-progress.json");
    if (!fs.existsSync(tufPath)) return { exactIds, normKeys };
    const parsed = JSON.parse(fs.readFileSync(tufPath, "utf8"));
    const statuses = parsed?.statuses || parsed || {};
    for (const [id, st] of Object.entries(statuses)) {
      if (st === "solved") {
        exactIds.add(id);
        normKeys.add(normKey(id));
        normKeys.add(normKey(stripTrailingDigits(id)));
      }
    }
  } catch {
    // ignore invalid TUF progress file
  }
  return { exactIds, normKeys };
}

function readLeetCodeUsernameFallback(configured) {
  if (configured && String(configured).trim()) return String(configured).trim();
  try {
    if (process.env.APPDATA) {
      for (const appDir of ["Antigravity IDE", "antigravity", "Code"]) {
        const settingsPath = path.join(process.env.APPDATA, appDir, "User", "settings.json");
        if (fs.existsSync(settingsPath)) {
          const parsed = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
          if (parsed && parsed["leetcodePractice.leetcodeUsername"]) {
            return String(parsed["leetcodePractice.leetcodeUsername"]).trim();
          }
        }
      }
    }
  } catch {
    // ignore
  }
  return "";
}

function postJson(url, payload, headers = {}, timeout = 8000) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload);
    const req = https.request(
      url,
      {
        method: "POST",
        timeout,
        headers: {
          "Content-Type": "application/json",
          "User-Agent": "Mozilla/5.0",
          "Content-Length": Buffer.byteLength(body),
          ...headers
        }
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode || 0, json: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
          } catch {
            resolve({ status: res.statusCode || 0, json: null });
          }
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("Request timed out")));
    req.on("error", reject);
    req.write(body);
    req.end();
  });
}

async function fetchLeetCodeAcSlugs(username) {
  const slugs = new Set();
  const clean = String(username || "").trim();
  if (!clean) return slugs;
  try {
    const { status, json } = await postJson(
      "https://leetcode.com/graphql",
      {
        query: "query recentAc($username: String!, $limit: Int!) { recentAcSubmissionList(username: $username, limit: $limit) { titleSlug } }",
        variables: { username: clean, limit: 100 }
      },
      { Referer: "https://leetcode.com/" }
    );
    if (status >= 200 && status < 300 && Array.isArray(json?.data?.recentAcSubmissionList)) {
      for (const item of json.data.recentAcSubmissionList) {
        if (item?.titleSlug) slugs.add(String(item.titleSlug).toLowerCase());
      }
    }
  } catch {
    // offline or unavailable
  }
  return slugs;
}

async function fetchGfgProfileSolvedIds(gfgUsername) {
  const ids = new Set();
  const clean = String(gfgUsername || "").trim();
  if (!clean) return ids;
  try {
    const { status, json } = await postJson(
      "https://practiceapi.geeksforgeeks.org/api/v1/user/problems/submissions/",
      { handle: clean, requestType: "", year: "", month: "" },
      { Referer: "https://www.geeksforgeeks.org/" }
    );
    if (status >= 200 && status < 300 && json?.result && typeof json.result === "object") {
      for (const bucket of Object.values(json.result)) {
        if (!bucket || typeof bucket !== "object") continue;
        for (const item of Object.values(bucket)) {
          if (item?.slug) ids.add(String(item.slug));
        }
      }
    }
  } catch {
    // ignore GfG profile error
  }
  return ids;
}

/**
 * Compares every GfG problem loaded in cache against workspace solutions,
 * TUF progress, LeetCode AC submissions, and optional GfG user profile,
 * marking newly matched problems as solved.
 */
async function syncSolvedProblems(deps, options = {}) {
  const { cache, progress, context } = deps;
  const problems = collectKnownProblems(cache);
  const workspaceRoot = options.workspaceRoot || vscode.workspace.workspaceFolders?.[0]?.uri?.fsPath || "";
  const gfgFolderName = vscode.workspace.getConfiguration("gfgPractice").get("workspaceStorageFolder", "gfg-solutions");
  const lcUsername = options.leetcodeUsername ?? readLeetCodeUsernameFallback(vscode.workspace.getConfiguration("gfgPractice").get("leetcodeUsername", ""));
  const gfgUsername = options.gfgUsername ?? vscode.workspace.getConfiguration("gfgPractice").get("gfgUsername", "");

  const wsSignals = buildSolvedSignalsFromWorkspace(workspaceRoot, gfgFolderName);
  const tufSignals = readTufSolvedIds(options.globalStorageDir ?? context?.globalStorageUri?.fsPath);

  const fetchLc = options.fetchLeetCodeAcSlugs || fetchLeetCodeAcSlugs;
  const fetchGfg = options.fetchGfgProfileSolvedIds || fetchGfgProfileSolvedIds;
  const [remoteLcSlugs, remoteGfgIds] = options.offline
    ? [new Set(), new Set()]
    : await Promise.all([fetchLc(lcUsername), fetchGfg(gfgUsername)]);

  const allExactIds = new Set([...wsSignals.exactIds, ...tufSignals.exactIds, ...remoteGfgIds]);
  const allNormKeys = new Set([...wsSignals.normKeys, ...tufSignals.normKeys]);
  for (const gid of remoteGfgIds) allNormKeys.add(normKey(stripTrailingDigits(gid)));
  const allLcSlugs = new Set([...wsSignals.lcSlugs, ...remoteLcSlugs]);

  const toMark = [];
  let alreadySolved = 0;

  for (const p of problems) {
    if (progress.getStatus(p.id) === "solved") {
      alreadySolved += 1;
      continue;
    }
    const baseId = stripTrailingDigits(p.id);
    const idNorm = normKey(p.id);
    const baseNorm = normKey(baseId);
    const titleNorm = normKey(p.title);

    let matched =
      allExactIds.has(p.id) ||
      allExactIds.has(baseId) ||
      (idNorm && allNormKeys.has(idNorm)) ||
      (baseNorm && allNormKeys.has(baseNorm)) ||
      (titleNorm && allNormKeys.has(titleNorm));

    if (!matched && allLcSlugs.size > 0) {
      const lcMatch = findLeetCodeMatch(p);
      if (lcMatch && allLcSlugs.has(String(lcMatch.slug || "").toLowerCase())) {
        matched = true;
      }
    }

    if (matched) {
      toMark.push(p);
    }
  }

  const newlyMarkedCount = await progress.markManySolved(toMark.map((p) => p.id));
  if (newlyMarkedCount > 0 && deps.tree) {
    deps.tree.refresh();
  }

  return {
    checkedCount: problems.length,
    alreadySolved,
    newlyMarkedCount,
    newlyMarked: toMark.map((p) => ({ id: p.id, title: p.title }))
  };
}

module.exports = {
  normKey,
  stripTrailingDigits,
  hasSolvedImplementation,
  collectKnownProblems,
  buildSolvedSignalsFromWorkspace,
  syncSolvedProblems
};
