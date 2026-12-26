"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findLeetCodeMatch = findLeetCodeMatch;
exports.findTufMatch = findTufMatch;
exports.formatLeetCodeComment = formatLeetCodeComment;
exports.prependLeetCodeCommentIfMissing = prependLeetCodeCommentIfMissing;
const fs = require("fs");
const path = require("path");

let cachedMap = null;

function norm(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function toResult(entry) {
    if (!Array.isArray(entry) || !entry[1])
        return null;
    const [id, slug, title, difficulty] = entry;
    return {
        id: String(id || ""),
        slug: String(slug),
        title: String(title || slug),
        difficulty: String(difficulty || ""),
        url: `https://leetcode.com/problems/${slug}/`
    };
}

function getLiveLeetCodeCachePath() {
    if (process.env.APPDATA) {
        return path.join(process.env.APPDATA, "Antigravity IDE", "User", "globalStorage", "sharmag88.leetcode-practice", "problemset-cache.json");
    }
    return null;
}

function loadMap() {
    if (cachedMap)
        return cachedMap;
    let aliasByGfgId = {};
    let byNorm = {};
    try {
        const bundledPath = path.join(__dirname, "..", "data", "leetcodeMap.json");
        if (fs.existsSync(bundledPath)) {
            const parsed = JSON.parse(fs.readFileSync(bundledPath, "utf8"));
            if (parsed && parsed.aliasByGfgId)
                aliasByGfgId = parsed.aliasByGfgId;
            if (parsed && parsed.byNorm)
                byNorm = parsed.byNorm;
        }
    }
    catch {
        // Ignore bundled map read errors
    }
    try {
        const livePath = getLiveLeetCodeCachePath();
        if (livePath && fs.existsSync(livePath)) {
            const arr = JSON.parse(fs.readFileSync(livePath, "utf8"));
            if (Array.isArray(arr)) {
                for (const p of arr) {
                    if (!p || !p.titleSlug || !p.title)
                        continue;
                    const entry = [String(p.id || ""), String(p.titleSlug), String(p.title), String(p.difficulty || "")];
                    const nt = norm(p.title);
                    const ns = norm(p.titleSlug);
                    if (nt && !byNorm[nt])
                        byNorm[nt] = entry;
                    if (ns && !byNorm[ns])
                        byNorm[ns] = entry;
                }
            }
        }
    }
    catch {
        // Ignore live cache read errors
    }
    cachedMap = { aliasByGfgId, byNorm };
    return cachedMap;
}

function findLeetCodeMatch(problem) {
    if (!problem)
        return null;
    const { aliasByGfgId, byNorm } = loadMap();
    const id = String(problem.id || "");
    if (id && aliasByGfgId[id]) {
        return toResult(aliasByGfgId[id]);
    }
    const titleKey = norm(problem.title);
    if (titleKey && byNorm[titleKey]) {
        return toResult(byNorm[titleKey]);
    }
    const slugNoNum = id.replace(/-?\d+$/, "");
    const slugKey = norm(slugNoNum);
    if (slugKey && byNorm[slugKey]) {
        return toResult(byNorm[slugKey]);
    }
    const fullIdKey = norm(id);
    if (fullIdKey && byNorm[fullIdKey]) {
        return toResult(byNorm[fullIdKey]);
    }
    return null;
}

function formatLeetCodeComment(match, language) {
    if (!match)
        return "";
    const prefix = language === "python" ? "#" : "//";
    const label = match.id ? `${match.id}. ${match.title}` : match.title;
    return `${prefix} LeetCode: ${match.url} (${label})`;
}

function prependLeetCodeCommentIfMissing(code, match, language) {
    if (!match || /leetcode\.com\/problems\//i.test(code)) {
        return code;
    }
    const line = formatLeetCodeComment(match, language);
    if (!line)
        return code;
    const eol = code.includes("\r\n") ? "\r\n" : "\n";
    return line + eol + code;
}

let cachedTufMap = null;

function findTufDataDir() {
    const candidates = [
        path.join(__dirname, "..", "..", "..", "tuf-striver-dsa", "data")
    ];
    const home = process.env.USERPROFILE || process.env.HOME || "";
    if (home) {
        for (const rootDir of [".antigravity-ide", ".vscode"]) {
            const extRoot = path.join(home, rootDir, "extensions");
            try {
                if (fs.existsSync(extRoot)) {
                    for (const name of fs.readdirSync(extRoot)) {
                        if (name.startsWith("sharmag88.tuf-striver-dsa")) {
                            candidates.push(path.join(extRoot, name, "data"));
                        }
                    }
                }
            }
            catch {
                // ignore unreadable extensions directory
            }
        }
    }
    return candidates.find((d) => fs.existsSync(d)) || null;
}

function loadTufMap() {
    if (cachedTufMap)
        return cachedTufMap;
    const byGfgSlug = new Map();
    const byLcSlug = new Map();
    const byNorm = new Map();
    const dataDir = findTufDataDir();
    if (dataDir) {
        const sheets = ["a2zSheet.json", "sdeSheet.json", "planlyMarkSheet.json", "patternMasterySheet.json"];
        for (const file of sheets) {
            const full = path.join(dataDir, file);
            if (!fs.existsSync(full))
                continue;
            try {
                const parsed = JSON.parse(fs.readFileSync(full, "utf8"));
                const walk = (node) => {
                    if (Array.isArray(node)) {
                        for (const item of node)
                            walk(item);
                    }
                    else if (node && typeof node === "object") {
                        const tufUrl = String(node.tufUrl || (typeof node.url === "string" && /takeuforward\.org/i.test(node.url) ? node.url : "")).trim();
                        if (tufUrl && (node.id || node.title)) {
                            const entry = { id: String(node.id || ""), title: String(node.title || node.id || ""), url: tufUrl };
                            const gfgMatch = /geeksforgeeks\.org\/problems\/([^/?#]+)/i.exec(String(node.gfgUrl || ""));
                            if (gfgMatch && !byGfgSlug.has(gfgMatch[1].toLowerCase()))
                                byGfgSlug.set(gfgMatch[1].toLowerCase(), entry);
                            const lcMatch = /leetcode\.com\/problems\/([^/?#]+)/i.exec(String(node.leetcodeUrl || ""));
                            if (lcMatch && !byLcSlug.has(lcMatch[1].toLowerCase()))
                                byLcSlug.set(lcMatch[1].toLowerCase(), entry);
                            const nId = norm(node.id);
                            if (nId && !byNorm.has(nId))
                                byNorm.set(nId, entry);
                            const nTitle = norm(node.title);
                            if (nTitle && !byNorm.has(nTitle))
                                byNorm.set(nTitle, entry);
                        }
                        for (const val of Object.values(node)) {
                            if (Array.isArray(val))
                                walk(val);
                        }
                    }
                };
                walk(parsed);
            }
            catch {
                // ignore bad sheet JSON
            }
        }
    }
    cachedTufMap = { byGfgSlug, byLcSlug, byNorm };
    return cachedTufMap;
}

function findTufMatch(problem) {
    if (!problem)
        return null;
    const { byGfgSlug, byLcSlug, byNorm } = loadTufMap();
    const id = String(problem.id || "");
    if (id && byGfgSlug.has(id.toLowerCase()))
        return byGfgSlug.get(id.toLowerCase());
    const gfgSlug = /geeksforgeeks\.org\/problems\/([^/?#]+)/i.exec(String(problem.url || ""))?.[1];
    if (gfgSlug && byGfgSlug.has(gfgSlug.toLowerCase()))
        return byGfgSlug.get(gfgSlug.toLowerCase());
    const lcMatch = findLeetCodeMatch(problem);
    if (lcMatch?.slug && byLcSlug.has(lcMatch.slug.toLowerCase()))
        return byLcSlug.get(lcMatch.slug.toLowerCase());
    const idKey = norm(id);
    if (idKey && byNorm.has(idKey))
        return byNorm.get(idKey);
    const baseKey = norm(id.replace(/(?:--?\d+)+$/, ""));
    if (baseKey && byNorm.has(baseKey))
        return byNorm.get(baseKey);
    const titleKey = norm(problem.title);
    if (titleKey && byNorm.has(titleKey))
        return byNorm.get(titleKey);
    return null;
}
