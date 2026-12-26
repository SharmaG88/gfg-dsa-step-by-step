"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerCommands = registerCommands;
exports.defaultCases = defaultCases;
exports.caseToRunnable = caseToRunnable;
exports.getCases = getCases;
exports.languagesFor = languagesFor;
exports.tryRegisterOpenFile = tryRegisterOpenFile;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const solutionFiles_1 = require("./runner/solutionFiles");
const codeRunner_1 = require("./runner/codeRunner");
const topicScraper_1 = require("./scraper/topicScraper");
const problemDetailScraper_1 = require("./scraper/problemDetailScraper");
const gfgApi_1 = require("./scraper/gfgApi");
const sanitize_1 = require("./scraper/sanitize");
const types_1 = require("./types");
const browserHelper = require("./practice/browserHelper");
const leetcodeMapper_1 = require("./runner/leetcodeMapper");
const solvedSync_1 = require("./progress/solvedSync");
const LABEL = 'GfG DSA';
const CASES_KEY = 'gfgPractice.cases';
const FALLBACK_LANGUAGES = [
    { id: 'cpp', label: 'C++' },
    { id: 'java', label: 'Java' },
    { id: 'python', label: 'Python' },
    { id: 'javascript', label: 'JavaScript' },
    { id: 'c', label: 'C' }
];
const EXT_TO_LANGUAGE = { '.cpp': 'cpp', '.cc': 'cpp', '.java': 'java', '.py': 'python', '.js': 'javascript', '.c': 'c', '.cs': 'csharp' };
const CASE_HINTS = {
    args: 'Type each value the way the examples show it, e.g. 5, [1, 2, 3] or abc.',
    rawLabel: 'Raw input (stdin)',
    rawPlaceholder: 'One test case, as the judge reads it',
    raw: 'One test case exactly as the judge reads it: each argument on its own line, arrays as space-separated values. Do not add the number of test cases.'
};
function registerCommands(deps) {
    const { context, tree } = deps;
    deps.panels.stateProvider = (problem, language) => panelState(deps, problem, language);
    context.subscriptions.push(vscode.commands.registerCommand('gfgPractice.refresh', () => refreshTopicList(deps)), vscode.commands.registerCommand('gfgPractice.syncSolved', () => syncSolvedCommand(deps)), vscode.commands.registerCommand('gfgPractice.filterByDifficulty', () => filterByDifficulty(deps)), vscode.commands.registerCommand('gfgPractice.search', () => searchProblems(deps)), vscode.commands.registerCommand('gfgPractice.clearFilters', () => clearFilters(deps)), vscode.commands.registerCommand('gfgPractice.setStatusFilter', () => setStatusFilter(deps)), vscode.commands.registerCommand('gfgPractice.openProblem', (summary) => openProblem(deps, summary)), vscode.commands.registerCommand('gfgPractice.runSample', (arg) => runSampleCommand(deps, arg)), vscode.commands.registerCommand('gfgPractice.openInBrowser', (arg) => openInBrowserCommand(deps, arg)), vscode.commands.registerCommand('gfgPractice.openOnLeetCode', (arg) => openOnLeetCodeCommand(deps, arg)), vscode.commands.registerCommand('gfgPractice.openOnTuf', (arg) => openOnTufCommand(deps, arg)), vscode.commands.registerCommand('gfgPractice.quickOpenPlatform', (arg) => quickOpenPlatformCommand(deps, arg)), vscode.commands.registerCommand('gfgPractice.markSolved', (arg) => markSolvedCommand(deps, arg, true)), vscode.commands.registerCommand('gfgPractice.markUnsolved', (arg) => markSolvedCommand(deps, arg, false)), vscode.commands.registerCommand('gfgPractice.pickLanguage', (arg) => pickLanguageCommand(deps, arg)), vscode.commands.registerCommand('gfgPractice.toggleFavorite', (arg) => toggleFavoriteCommand(deps, arg)), vscode.commands.registerCommand('gfgPractice.addFavorite', (arg) => toggleFavoriteCommand(deps, arg, true)), vscode.commands.registerCommand('gfgPractice.removeFavorite', (arg) => toggleFavoriteCommand(deps, arg, false)), browserHelper.registerSetupCommand(vscode, context, 'gfgPractice', LABEL), deps.progress.onDidChange(() => pushStateToPanels(deps)));
    void tree;
}
async function syncSolvedCommand(deps) {
    const res = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'GfG DSA: checking problems against solved submissions...' }, () => (0, solvedSync_1.syncSolvedProblems)(deps));
    const totalSolved = res.alreadySolved + res.newlyMarkedCount;
    vscode.window.showInformationMessage(`GfG DSA: checked ${res.checkedCount} problems — marked ${res.newlyMarkedCount} new as solved (${totalSolved} total solved).`);
    return res;
}
async function refreshTopicList(deps) {
    await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: 'GfG DSA: fetching topic list' }, async () => {
        const { topics, usedFallback } = await (0, topicScraper_1.fetchTopics)();
        await deps.cache.setTopics(topics);
        await (0, solvedSync_1.syncSolvedProblems)(deps);
        deps.tree.refresh();
        if (usedFallback) {
            vscode.window.showWarningMessage('GfG DSA: could not confirm the live topic list, so a cached known-good list is being used instead. ' +
                'Per-topic problem lists still load live when you expand a topic.');
        }
        else {
            vscode.window.showInformationMessage(`GfG DSA: loaded ${topics.length} topics (${topics.reduce((s, t) => s + t.problemCount, 0)} problems total). Expand a topic to load its problems.`);
        }
    });
}
async function ensureTopicsLoaded(deps) {
    const ttl = vscode.workspace.getConfiguration('gfgPractice').get('problemCacheTtlHours', 24);
    if (!deps.cache.isTopicListFresh(ttl)) {
        await refreshTopicList(deps);
    }
}
async function filterByDifficulty(deps) {
    const picked = await vscode.window.showQuickPick(types_1.ALL_DIFFICULTIES.map((d) => ({ label: d, picked: deps.tree.filter.difficulties.includes(d) })), { canPickMany: true, placeHolder: 'Select difficulty levels to show (none = all)' });
    if (picked === undefined)
        return;
    deps.tree.filter.difficulties = picked.map((p) => p.label);
    deps.tree.refresh();
}
async function searchProblems(deps) {
    const text = await vscode.window.showInputBox({
        prompt: 'Search problems by title (only searches topics you\'ve already expanded)',
        value: deps.tree.filter.searchText
    });
    if (text === undefined)
        return;
    deps.tree.filter.searchText = text;
    deps.tree.refresh();
}
function clearFilters(deps) {
    deps.tree.filter = { difficulties: [], tags: [], status: 'any', searchText: '' };
    deps.tree.refresh();
}
async function setStatusFilter(deps) {
    const options = [
        { label: 'All', value: 'any' },
        { label: 'Unsolved only', value: ['unsolved'] },
        { label: 'Attempted only', value: ['attempted'] },
        { label: 'Solved only', value: ['solved'] },
        { label: 'Unsolved + Attempted', value: ['unsolved', 'attempted'] }
    ];
    const picked = await vscode.window.showQuickPick(options.map((o) => o.label), { placeHolder: 'Filter by status' });
    if (!picked)
        return;
    deps.tree.filter.status = options.find((o) => o.label === picked).value;
    deps.tree.refresh();
}
/** Languages the site offers for this problem, in the site's order; the old fixed list when unknown. */
function languagesFor(problem) {
    return Array.isArray(problem?.languages) && problem.languages.length ? problem.languages : FALLBACK_LANGUAGES;
}
async function resolveLanguage(problem, progress) {
    const available = languagesFor(problem).map((l) => l.id);
    const remembered = progress.get(problem.id).lastLanguage;
    if (remembered && available.includes(remembered))
        return remembered;
    // A language the site does not list for this problem (e.g. C) still opens if the user already has that file.
    if (remembered && await (0, solutionFiles_1.existingSolutionPath)(problem, remembered))
        return remembered;
    const preferred = vscode.workspace.getConfiguration('gfgPractice').get('defaultLanguage', 'cpp');
    return available.includes(preferred) ? preferred : available[0];
}
// ---------------------------------------------------------------------------
// Problem details: GfG's JSON API first, the page scrape only as a fallback.
// ---------------------------------------------------------------------------
function mergeApiDetail(fresh, summary, cached) {
    // Keep the topic the problem was opened from in front of the API's tags.
    const keepTags = (Array.isArray(summary?.tags) && summary.tags.length ? summary.tags : null) ??
        (Array.isArray(cached?.tags) && cached.tags.length ? cached.tags : null);
    const tags = keepTags ? [...new Set([...keepTags, ...fresh.tags])] : fresh.tags;
    return { ...fresh, tags, difficulty: cached?.difficulty ?? summary?.difficulty ?? fresh.difficulty, url: summary?.url || cached?.url || fresh.url };
}
async function fetchDetailViaBrowser(summary) {
    const { detail, warning } = await (0, problemDetailScraper_1.fetchProblemDetailViaBrowser)(summary.url);
    if (warning) {
        vscode.window.showWarningMessage(`GfG DSA: ${warning}`);
    }
    return {
        ...detail,
        difficulty: detail.difficulty ?? summary.difficulty,
        tags: detail.tags.length ? detail.tags : (summary.tags ?? [])
    };
}
/**
 * Returns the problem's detail, upgrading a cached one that predates the API
 * loader (those have unreliable samples). Never throws away a usable cached
 * detail: if the API is unreachable, the old one keeps working.
 */
async function getProblemDetailCached(deps, summary, options) {
    const cached = deps.cache.getProblemDetail(summary.id);
    if (cached && cached.apiVersion === gfgApi_1.API_DETAIL_VERSION) {
        return cached;
    }
    const load = async () => {
        try {
            const fresh = await (0, gfgApi_1.fetchProblemDetailViaApi)(summary.id, summary.url ?? cached?.url, sanitize_1.sanitizeProblemHtml);
            const merged = mergeApiDetail(fresh, summary, cached);
            await deps.cache.setProblemDetail(merged);
            return merged;
        }
        catch (apiError) {
            if (cached) {
                return cached;
            }
            try {
                const scraped = await fetchDetailViaBrowser(summary);
                await deps.cache.setProblemDetail(scraped);
                return scraped;
            }
            catch (browserError) {
                throw new Error(`${apiError?.message ?? apiError}; page fallback also failed: ${browserError?.message ?? browserError}`);
            }
        }
    };
    if (options?.quiet) {
        return load();
    }
    return vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `GfG DSA: loading "${summary.title ?? summary.id}"` }, load);
}
async function openProblem(deps, summary) {
    if (!summary || !summary.id) {
        vscode.window.showWarningMessage('GfG DSA: pick a problem from the sidebar to open it.');
        return;
    }
    await ensureTopicsLoaded(deps);
    try {
        const detail = await getProblemDetailCached(deps, summary);
        const language = await resolveLanguage(detail, deps.progress);
        await showProblem(deps, detail, language);
    }
    catch (err) {
        vscode.window.showErrorMessage(`GfG DSA: could not open "${summary.title}" — ${err?.message ?? err}`);
    }
}
/**
 * The problem with the site's starter code and driver for every language.
 * A detail cached by an older version only has what was scraped for one
 * language; creating another language's file from it would leave a stub.
 */
async function currentDetail(deps, problem) {
    if (problem.apiVersion === gfgApi_1.API_DETAIL_VERSION) {
        return problem;
    }
    try {
        return await getProblemDetailCached(deps, problem, { quiet: true });
    }
    catch {
        return problem;
    }
}
async function showProblem(deps, detail, language) {
    const filePath = await (0, solutionFiles_1.ensureSolutionFile)(detail, language);
    deps.registry.register({ problem: detail, language, filePath });
    await vscode.commands.executeCommand('setContext', 'gfgPractice.hasActiveProblem', true);
    const doc = await vscode.workspace.openTextDocument(filePath);
    await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One, preview: false });
    deps.tracker?.setActiveProblem({ id: detail.id, title: detail.title });
    deps.panels.show(detail, language, (action) => handlePanelAction(deps, detail, language, filePath, action));
}
/**
 * Lets Run / Open-in-browser work on a solution file that was opened straight
 * from the explorer (e.g. after a window reload) rather than from the sidebar:
 * solution files live in a folder named after the problem id.
 */
function tryRegisterOpenFile(deps, filePath) {
    if (!filePath) {
        return undefined;
    }
    const known = deps.registry.lookup(filePath);
    if (known) {
        return known;
    }
    const language = EXT_TO_LANGUAGE[path.extname(filePath).toLowerCase()];
    const folderName = path.basename(path.dirname(filePath));
    // Problem ids are lower-case; on Windows and macOS the same folder can be reached in any letter case.
    const ids = folderName === folderName.toLowerCase() ? [folderName] : [folderName, folderName.toLowerCase()];
    // Without a cached detail the sidebar summary is enough: the first run loads the rest.
    let detail;
    for (const id of ids) {
        detail = deps.cache.getProblemDetail(id) ?? deps.cache.findLoadedProblemSummary(id);
        if (detail)
            break;
    }
    if (!detail && language) {
        const configuredFolder = vscode.workspace
            .getConfiguration('gfgPractice')
            .get('workspaceStorageFolder', 'gfg-solutions');
        const problemDir = path.dirname(filePath);
        const parentName = path.basename(path.dirname(problemDir)).toLowerCase();
        const fileBase = path.basename(filePath, path.extname(filePath)).toLowerCase();
        const slug = folderName.toLowerCase();
        if (parentName === String(configuredFolder).toLowerCase() && fileBase === slug) {
            const cleanedTitle = slug
                .replace(/\d+$/, '')
                .replace(/[-_]+/g, ' ')
                .trim()
                .replace(/\b\w/g, (c) => c.toUpperCase()) || slug;
            detail = {
                id: slug,
                title: cleanedTitle,
                url: `https://www.geeksforgeeks.org/problems/${slug}/1`
            };
        }
    }
    if (!language || !detail) {
        return undefined;
    }
    const entry = { problem: detail, language, filePath };
    deps.registry.register(entry);
    return entry;
}
// ---------------------------------------------------------------------------
// Test cases
// ---------------------------------------------------------------------------
/** The statement's examples as editable cases (or the judge's default case when there are none). */
function defaultCases(problem) {
    const format = problem?.inputFormat;
    const emptyArgs = () => (format ? format.labels.map(() => '') : []);
    const cases = [];
    for (const sample of problem?.samples || []) {
        if (format && Array.isArray(sample.args)) {
            cases.push({ mode: 'args', args: sample.args.map(String), raw: sample.stdin ?? '', expected: sample.output ?? '', display: sample.input });
        }
        else if (typeof sample.stdin === 'string') {
            cases.push({ mode: 'raw', args: emptyArgs(), raw: sample.stdin, expected: sample.output ?? '', display: sample.input });
        }
        else if (format) {
            // Could not be mapped onto the arguments automatically: the user fills the boxes.
            cases.push({ mode: 'args', args: emptyArgs(), raw: '', expected: sample.output ?? '', display: sample.input });
        }
        else {
            cases.push({ mode: 'raw', args: [], raw: problem.apiVersion ? '' : (0, codeRunner_1.legacyDisplayToStdin)(sample.input), expected: sample.output ?? '', display: sample.input });
        }
    }
    if (cases.length === 0 && problem?.defaultCase) {
        const dc = problem.defaultCase;
        cases.push(format && Array.isArray(dc.args)
            ? { mode: 'args', args: dc.args.map(String), raw: dc.stdin ?? '', expected: '' }
            : { mode: 'raw', args: emptyArgs(), raw: dc.stdin ?? '', expected: '' });
    }
    if (cases.length === 0) {
        cases.push({ mode: format ? 'args' : 'raw', args: emptyArgs(), raw: '', expected: '', custom: true });
    }
    return cases;
}
function sanitizeCases(problem, rawCases) {
    const format = problem?.inputFormat;
    if (!Array.isArray(rawCases))
        return null;
    return rawCases.slice(0, 30).map((c) => {
        const args = Array.isArray(c?.args) ? c.args.map((v) => String(v ?? '')) : [];
        return {
            mode: c?.mode === 'args' && format ? 'args' : 'raw',
            args: format ? format.labels.map((_, i) => args[i] ?? '') : [],
            raw: String(c?.raw ?? ''),
            expected: String(c?.expected ?? ''),
            display: c?.display ? String(c.display) : '',
            custom: Boolean(c?.custom)
        };
    });
}
/**
 * Saved cases are stored as { v, cases }, v being the detail format they were
 * edited against. When the problem detail has been re-read in a newer format,
 * its examples are the fresh ones again and only cases the user added are kept.
 */
function getCases(deps, problem) {
    const saved = deps.context.globalState.get(CASES_KEY, {})[problem.id];
    const stored = Array.isArray(saved) ? { v: undefined, cases: saved } : saved;
    const cases = sanitizeCases(problem, stored?.cases);
    if (!cases || !cases.length) {
        return defaultCases(problem);
    }
    if (stored.v === (problem.apiVersion ?? 0)) {
        return cases;
    }
    return [...defaultCases(problem), ...cases.filter((c) => c.custom)].slice(0, 30);
}
async function saveCases(deps, problem, cases) {
    const all = { ...deps.context.globalState.get(CASES_KEY, {}) };
    const clean = sanitizeCases(problem, cases);
    // Unedited examples are not stored, so they keep following the problem detail.
    const untouched = clean && JSON.stringify(clean) === JSON.stringify(sanitizeCases(problem, defaultCases(problem)));
    if (clean && clean.length && !untouched) {
        all[problem.id] = { v: problem.apiVersion ?? 0, cases: clean };
    }
    else if (problem.id in all) {
        delete all[problem.id];
    }
    else {
        return;
    }
    await deps.context.globalState.update(CASES_KEY, all);
}
/** A panel case -> what the runner needs: judge stdin for one test case, text to show, expected output. */
function caseToRunnable(problem, testCase) {
    const format = problem?.inputFormat;
    if (testCase.mode === 'args' && format) {
        const args = format.labels.map((_, i) => String(testCase.args?.[i] ?? ''));
        // All boxes empty normally means "not filled in yet"; for a lone string argument of an
        // example (or a case with an expected output) the empty string is the input.
        const blankIsInput = format.datatypes.every((d) => /^(STRING|CHAR|CHARACTER)$/i.test(d || '')) &&
            Boolean(testCase.display || String(testCase.expected ?? '').trim());
        const filled = args.some((a) => a.trim() !== '') || blankIsInput;
        return {
            stdin: filled ? (0, gfgApi_1.argsToStdin)(args, format) : undefined,
            // Built from the argument boxes: sent as built, so an empty last string argument stays a line of its own.
            exact: true,
            input: format.labels.map((label, i) => `${label} = ${args[i]}`).join('\n'),
            output: testCase.expected
        };
    }
    return { stdin: String(testCase.raw ?? ''), input: String(testCase.raw ?? ''), output: testCase.expected };
}
function panelState(deps, problem, language) {
    const tracker = deps.tracker;
    const languages = languagesFor(problem);
    return {
        status: deps.progress.getStatus(problem.id),
        favorite: deps.progress.isFavorite(problem.id),
        seconds: tracker ? tracker.getSeconds(problem.id) : 0,
        timerRunning: Boolean(tracker && tracker.isRunning() && tracker.active?.id === problem.id),
        timerEnabled: Boolean(tracker && tracker.timerEnabled),
        cases: getCases(deps, problem),
        labels: problem.inputFormat?.labels ?? null,
        hints: CASE_HINTS,
        languages: languages.some((l) => l.id === language)
            ? languages
            : [...languages, { id: language, label: types_1.LANGUAGE_LABELS?.[language] ?? language }]
    };
}
function pushStateToPanels(deps) {
    for (const problemId of deps.panels.panels.keys()) {
        deps.panels.postState(problemId, { status: deps.progress.getStatus(problemId), favorite: deps.progress.isFavorite(problemId) });
    }
}
// ---------------------------------------------------------------------------
// Solved / favourite state
// ---------------------------------------------------------------------------
async function setSolved(deps, problem, solved) {
    if (solved) {
        // Solving it again keeps the first solved date, but still counts for a running session.
        if (deps.progress.getStatus(problem.id) !== 'solved') {
            await deps.progress.markSolved(problem.id);
        }
        deps.tracker?.markSolved(problem.id, problem.title);
    }
    else {
        await deps.progress.markUnsolved(problem.id);
        deps.tracker?.markUnsolved(problem.id);
    }
}
function summaryOf(problem) {
    return { id: problem.id, title: problem.title, url: problem.url, difficulty: problem.difficulty, tags: problem.tags };
}
async function toggleFavoriteCommand(deps, arg, force) {
    const problem = arg?.problem ?? resolveFromActiveEditorOrArg(deps, arg)?.problem;
    if (!problem?.id) {
        vscode.window.showWarningMessage('GfG DSA: select a problem in the sidebar (or open one) to change its favourite star.');
        return;
    }
    const on = typeof force === 'boolean' ? force : !deps.progress.isFavorite(problem.id);
    await deps.progress.setFavorite(summaryOf(problem), on);
}
// ---------------------------------------------------------------------------
// Panel actions, running, browser
// ---------------------------------------------------------------------------
async function handlePanelAction(deps, problem, language, filePath, action) {
    const type = typeof action === 'string' ? action : action?.type;
    switch (type) {
        case 'run':
            await runAndReport(deps, problem, language, filePath);
            break;
        case 'cases:run':
            await saveCases(deps, problem, action.cases);
            await runAndReport(deps, problem, language, filePath, { indices: Array.isArray(action.indices) ? action.indices : undefined });
            break;
        case 'cases:save':
            await saveCases(deps, problem, action.cases);
            break;
        case 'cases:reset':
            await saveCases(deps, problem, null);
            deps.panels.post(problem.id, { type: 'cases:set', cases: defaultCases(problem), labels: problem.inputFormat?.labels ?? null, hints: CASE_HINTS });
            break;
        case 'cases:toRaw': {
            const format = problem.inputFormat;
            const args = Array.isArray(action.args) ? action.args.map((v) => String(v ?? '')) : [];
            deps.panels.post(problem.id, { type: 'cases:rawValue', index: action.index, raw: format ? (0, gfgApi_1.argsToStdin)(args, format) : args.join('\n') });
            break;
        }
        case 'runCustom': // message shape of the previous panel version
            await runAndReport(deps, problem, language, filePath, { cases: [{ mode: 'raw', raw: String(action.input ?? ''), expected: String(action.expected ?? ''), args: [] }] });
            break;
        case 'openInBrowser':
            await openOnGfg(deps, problem, language, filePath);
            break;
        case 'openOnLeetCode':
            await openOnLeetCode(deps, problem, language, filePath);
            break;
        case 'markSolved':
            await setSolved(deps, problem, true);
            vscode.window.showInformationMessage(`Marked "${problem.title}" as solved locally.`);
            break;
        case 'markUnsolved':
            await setSolved(deps, problem, false);
            vscode.window.showInformationMessage(`Marked "${problem.title}" as unsolved locally.`);
            break;
        case 'toggleFavorite':
            await deps.progress.setFavorite(summaryOf(problem), !deps.progress.isFavorite(problem.id));
            break;
        case 'toggleTimer':
            // Clicking the badge of a problem that is not being timed switches the clock to it;
            // only the active problem's badge pauses and resumes.
            if (deps.tracker?.active?.id === problem.id) {
                deps.tracker.togglePause();
            }
            else {
                deps.tracker?.setActiveProblem({ id: problem.id, title: problem.title });
            }
            break;
        case 'sessionMenu':
            await vscode.commands.executeCommand('gfgPractice.sessionMenu');
            break;
        case 'pickLanguage':
            if (action.language && action.language !== language && languagesFor(problem).some((l) => l.id === action.language)) {
                await showProblem(deps, await currentDetail(deps, problem), action.language);
            }
            break;
        default:
            break;
    }
}
/**
 * Runs the problem's test cases (all of them unless `options.indices` picks
 * some) and reports to the panel. `options.cases` overrides the saved cases.
 */
async function runAndReport(deps, problem, language, filePath, options) {
    await vscode.workspace.saveAll(false);
    // A detail cached by an older version has unreliable samples: upgrade first.
    if (problem.apiVersion !== gfgApi_1.API_DETAIL_VERSION) {
        try {
            const upgraded = await getProblemDetailCached(deps, problem, { quiet: true });
            if (upgraded.apiVersion === gfgApi_1.API_DETAIL_VERSION) {
                problem = upgraded;
                deps.registry.register({ problem, language, filePath });
                if (deps.panels.isOpen(problem.id)) {
                    const current = problem;
                    deps.panels.show(current, language, (action) => handlePanelAction(deps, current, language, filePath, action));
                }
            }
        }
        catch {
            // keep going with what we have
        }
    }
    const allCases = options?.cases ?? getCases(deps, problem);
    const indices = (options?.indices ?? allCases.map((_, i) => i)).filter((i) => Number.isInteger(i) && i >= 0 && i < allCases.length);
    const ranEverything = !options?.cases && indices.length === allCases.length;
    deps.tracker?.setActiveProblem({ id: problem.id, title: problem.title });
    deps.panels.postRunning(problem.id, indices);
    const report = await vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Running "${problem.title}"...` }, () => (0, codeRunner_1.runCases)(filePath, language, problem, indices.map((i) => caseToRunnable(problem, allCases[i]))));
    deps.panels.postRunResult(problem.id, report, indices);
    await deps.progress.recordAttempt(problem.id, language);
    if (report.compileError) {
        vscode.window.showErrorMessage(`GfG DSA: ${report.compileError.split('\n').slice(0, 6).join('\n')}`);
        return report;
    }
    const total = report.results.length;
    const passed = report.results.filter((r) => r.passed && !r.skipped).length;
    const checked = report.results.filter((r) => r.hasExpected && !r.skipped).length;
    const autoMark = vscode.workspace.getConfiguration('gfgPractice').get('autoMarkSolved', true);
    if (total > 0 && passed === total) {
        // A program that printed nothing "matches" an expected empty list; that is not proof enough to mark it.
        const silent = report.results.some((r) => r.hasExpected && !String(r.actualOutput ?? '').trim());
        // setSolved also counts the problem in a running session, so it runs for an already-solved problem too.
        if (autoMark && ranEverything && checked > 0 && !silent) {
            await setSolved(deps, problem, true);
        }
        vscode.window.showInformationMessage(checked > 0 ? `✓ All ${total} case(s) passed!` : `Ran ${total} case(s). Add an expected output to have them checked.`);
    }
    else if (total > 0) {
        vscode.window.showWarningMessage(`${passed}/${total} case(s) passed. See the problem panel for details.`);
    }
    return report;
}
function resolveFromActiveEditorOrArg(deps, arg) {
    if (arg && typeof arg === 'object' && 'problem' in arg && 'filePath' in arg) {
        return arg;
    }
    const activeFilePath = vscode.window.activeTextEditor?.document.uri.fsPath;
    if (!activeFilePath)
        return undefined;
    return deps.registry.lookup(activeFilePath) ?? tryRegisterOpenFile(deps, activeFilePath);
}
async function runSampleCommand(deps, arg) {
    const resolved = resolveFromActiveEditorOrArg(deps, arg);
    if (!resolved) {
        vscode.window.showWarningMessage('GfG DSA: open a problem from the sidebar first, then use Run from its editor tab.');
        return;
    }
    await runAndReport(deps, resolved.problem, resolved.language, resolved.filePath);
}
/** Copies the submission code and opens the problem on GfG; the browser helper pastes it when installed. */
async function openOnGfg(deps, problem, language, filePath) {
    let code = null;
    if (filePath) {
        await vscode.workspace.saveAll(false);
        const fullCode = await fs.promises.readFile(filePath, 'utf-8');
        code = (0, solutionFiles_1.extractSubmissionCode)(fullCode, language, problem);
    }
    await browserHelper.openOnSite(vscode, deps.context, {
        url: problem.url,
        code,
        language,
        siteName: 'GeeksforGeeks',
        configSection: 'gfgPractice',
        commandPrefix: 'gfgPractice',
        label: LABEL
    });
}
async function openInBrowserCommand(deps, arg) {
    const resolved = resolveFromActiveEditorOrArg(deps, arg);
    const target = arg?.problem ?? resolved?.problem;
    if (!target?.url) {
        vscode.window.showWarningMessage('GfG DSA: could not determine which problem to open.');
        return;
    }
    // From the sidebar the clicked problem may not be the one in the editor: only send code that belongs to it.
    const sameProblem = resolved && resolved.problem.id === target.id;
    await openOnGfg(deps, sameProblem ? resolved.problem : target, sameProblem ? resolved.language : undefined, sameProblem ? resolved.filePath : undefined);
}
async function resolveLeetCodeUrl(problem, filePath) {
    const match = (0, leetcodeMapper_1.findLeetCodeMatch)(problem);
    if (match?.url)
        return match.url;
    if (filePath) {
        try {
            const text = await fs.promises.readFile(filePath, 'utf-8');
            const m = /https?:\/\/leetcode\.com\/problems\/[a-z0-9-]+\/?/i.exec(text);
            if (m)
                return m[0].endsWith('/') ? m[0] : `${m[0]}/`;
        }
        catch {
            // ignore missing/unreadable file
        }
    }
    return null;
}
/** Copies the submission code and opens the matching LeetCode problem; the browser helper pastes it when installed. */
async function openOnLeetCode(deps, problem, language, filePath) {
    let code = null;
    if (filePath) {
        await vscode.workspace.saveAll(false);
        const fullCode = await fs.promises.readFile(filePath, 'utf-8');
        code = (0, solutionFiles_1.extractSubmissionCode)(fullCode, language, problem);
    }
    const lcUrl = await resolveLeetCodeUrl(problem, filePath);
    if (!lcUrl) {
        vscode.window.showWarningMessage(`GfG DSA: no matching LeetCode problem found for "${problem?.title || problem?.id || 'this problem'}".`);
        return;
    }
    await browserHelper.openOnSite(vscode, deps.context, {
        url: lcUrl,
        code,
        language,
        siteName: 'LeetCode',
        configSection: 'gfgPractice',
        commandPrefix: 'gfgPractice',
        label: LABEL
    });
}
async function openOnLeetCodeCommand(deps, arg) {
    const resolved = resolveFromActiveEditorOrArg(deps, arg);
    const target = arg?.problem ?? resolved?.problem;
    if (!target) {
        vscode.window.showWarningMessage('GfG DSA: could not determine which problem to open.');
        return;
    }
    const sameProblem = resolved && resolved.problem.id === target.id;
    await openOnLeetCode(deps, sameProblem ? resolved.problem : target, sameProblem ? resolved.language : undefined, sameProblem ? resolved.filePath : undefined);
}
async function resolveTufUrl(problem, filePath) {
    if (problem?.tufUrl)
        return problem.tufUrl;
    const match = (0, leetcodeMapper_1.findTufMatch)(problem);
    if (match?.url)
        return match.url;
    if (filePath) {
        try {
            const text = await fs.promises.readFile(filePath, 'utf-8');
            const m = /https?:\/\/takeuforward\.org\/[^\s*)\]"'<>]+/i.exec(text);
            if (m)
                return m[0];
        }
        catch {
            // ignore missing/unreadable file
        }
    }
    return null;
}
async function openOnTuf(deps, problem, language, filePath, tufUrl) {
    let code = null;
    if (filePath) {
        await vscode.workspace.saveAll(false);
        const fullCode = await fs.promises.readFile(filePath, 'utf-8');
        code = (0, solutionFiles_1.extractSubmissionCode)(fullCode, language, problem);
    }
    await browserHelper.openOnSite(vscode, deps.context, {
        url: tufUrl,
        code,
        language,
        siteName: 'takeUforward',
        configSection: 'gfgPractice',
        commandPrefix: 'gfgPractice',
        label: LABEL
    });
}
async function openOnTufCommand(deps, arg) {
    const resolved = resolveFromActiveEditorOrArg(deps, arg);
    const target = arg?.problem ?? resolved?.problem;
    if (!target) {
        vscode.window.showWarningMessage('GfG DSA: could not determine which problem to open.');
        return;
    }
    const sameProblem = resolved && resolved.problem.id === target.id;
    const prob = sameProblem ? resolved.problem : target;
    const lang = sameProblem ? resolved.language : undefined;
    const fp = sameProblem ? resolved.filePath : undefined;
    const tufUrl = await resolveTufUrl(prob, fp);
    if (!tufUrl) {
        vscode.window.showWarningMessage(`GfG DSA: no matching takeUforward problem found for "${prob.title || prob.id}".`);
        return;
    }
    await openOnTuf(deps, prob, lang, fp, tufUrl);
}
async function quickOpenPlatformCommand(deps, arg) {
    const resolved = resolveFromActiveEditorOrArg(deps, arg);
    const target = arg?.problem ?? resolved?.problem;
    if (!target) {
        vscode.window.showWarningMessage('GfG DSA: open a problem first to launch it on a platform.');
        return;
    }
    const sameProblem = resolved && resolved.problem.id === target.id;
    const prob = sameProblem ? resolved.problem : target;
    const lang = sameProblem ? resolved.language : undefined;
    const fp = sameProblem ? resolved.filePath : undefined;

    const options = [];
    if (prob.url) {
        options.push({
            label: 'GeeksforGeeks (GfG)',
            description: 'Open presented GfG problem with code',
            run: () => openOnGfg(deps, prob, lang, fp)
        });
    }
    const lcUrl = await resolveLeetCodeUrl(prob, fp);
    if (lcUrl) {
        options.push({
            label: 'LeetCode',
            description: 'Open matching LeetCode problem with code',
            run: () => openOnLeetCode(deps, prob, lang, fp)
        });
    }
    const tufUrl = await resolveTufUrl(prob, fp);
    if (tufUrl) {
        options.push({
            label: 'TUF (takeUforward)',
            description: 'Open matching takeUforward problem with code',
            run: () => openOnTuf(deps, prob, lang, fp, tufUrl)
        });
    }

    if (options.length === 0) {
        vscode.window.showWarningMessage('GfG DSA: no platform URL found for this problem.');
        return;
    }
    if (options.length === 1) {
        await options[0].run();
        return;
    }
    const picked = await vscode.window.showQuickPick(options, {
        placeHolder: `Open "${prob.title}" on which platform?`
    });
    if (picked) {
        await picked.run();
    }
}
async function markSolvedCommand(deps, arg, solved) {
    const problem = arg?.problem ?? resolveFromActiveEditorOrArg(deps, arg)?.problem;
    if (!problem?.id) {
        vscode.window.showWarningMessage('GfG DSA: could not determine which problem to update.');
        return;
    }
    await setSolved(deps, problem, solved);
}
async function pickLanguageCommand(deps, arg) {
    const resolved = resolveFromActiveEditorOrArg(deps, arg);
    if (!resolved) {
        vscode.window.showWarningMessage('GfG DSA: open a problem first.');
        return;
    }
    const picked = await vscode.window.showQuickPick(languagesFor(resolved.problem).map((l) => ({ label: l.label, description: l.id === resolved.language ? 'current' : undefined, id: l.id })), { placeHolder: 'Choose language for this problem' });
    if (!picked)
        return;
    await showProblem(deps, await currentDetail(deps, resolved.problem), picked.id);
}
//# sourceMappingURL=commands.js.map
