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
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const cacheStore_1 = require("./cache/cacheStore");
const progressStore_1 = require("./progress/progressStore");
const problemTreeProvider_1 = require("./tree/problemTreeProvider");
const problemPanel_1 = require("./panels/problemPanel");
const openSolutionsRegistry_1 = require("./runner/openSolutionsRegistry");
const commands_1 = require("./commands");
const browserManager_1 = require("./scraper/browserManager");
const practiceTracker_1 = require("./practice/practiceTracker");
async function migrateLegacyGlobalStorage(context) {
    const targetDir = context.globalStorageUri.fsPath;
    const legacyDir = path.join(path.dirname(targetDir), 'aniket-johri.cpp-practice-vscode');
    try {
        if (!fs.existsSync(legacyDir))
            return;
        await fs.promises.mkdir(targetDir, { recursive: true });
        for (const fileName of ['gfg-practice-cache.json', 'gfg-practice-progress.json']) {
            const src = path.join(legacyDir, fileName);
            const dst = path.join(targetDir, fileName);
            if (fs.existsSync(src) && !fs.existsSync(dst)) {
                await fs.promises.copyFile(src, dst);
            }
        }
    }
    catch {
        // Ignore migration errors; extension starts cleanly with empty stores
    }
}
async function activate(context) {
    await migrateLegacyGlobalStorage(context);
    const cache = new cacheStore_1.CacheStore(context);
    const progress = new progressStore_1.ProgressStore(context);
    await Promise.all([cache.load(), progress.load()]);
    const tree = new problemTreeProvider_1.ProblemTreeProvider(cache, progress);
    const panels = new problemPanel_1.ProblemPanelManager(context.extensionUri);
    const registry = new openSolutionsRegistry_1.OpenSolutionsRegistry();
    const treeView = vscode.window.createTreeView('gfgPracticeProblems', { treeDataProvider: tree });
    const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 51);
    statusBar.command = 'gfgPractice.search';
    statusBar.tooltip = 'Search GeeksforGeeks DSA Step-by-Step problems';
    const updateStatusBar = () => {
        const solvedCount = Object.values(progress.entries || {}).filter((e) => e && e.status === 'solved').length;
        statusBar.text = `$(check) GfG DSA: ${solvedCount} solved`;
        statusBar.show();
    };
    const tracker = (0, practiceTracker_1.createPracticeTracker)(context, { configSection: 'gfgPractice', commandPrefix: 'gfgPractice', label: 'GfG DSA', shortPrefix: 'GfG ', startButtonText: '$(target) GfG Session', priority: 48 });
    const deps = { context, cache, progress, tree, panels, registry, tracker };
    const syncActiveContext = (editor) => {
        const filePath = editor?.document?.uri?.scheme === 'file' ? editor.document.uri.fsPath : undefined;
        // Also recognises solution files opened from the explorer (e.g. after a reload).
        const entry = filePath ? (0, commands_1.tryRegisterOpenFile)(deps, filePath) : undefined;
        void vscode.commands.executeCommand('setContext', 'gfgPractice.hasActiveProblem', Boolean(entry));
        if (entry) {
            // Only another problem's file moves the timer; notes, the panel or the terminal don't stop it.
            tracker.setActiveProblem({ id: entry.problem.id, title: entry.problem.title });
        }
    };
    updateStatusBar();
    syncActiveContext(vscode.window.activeTextEditor);
    context.subscriptions.push(
        treeView,
        statusBar,
        progress.onDidChange(() => updateStatusBar()),
        vscode.window.onDidChangeActiveTextEditor((editor) => syncActiveContext(editor))
    );
    context.subscriptions.push(tracker.onDidTick((snapshot) => panels.postTick(snapshot)));
    (0, commands_1.registerCommands)(deps);
    if (!cache.getTopics()) {
        vscode.window
            .showInformationMessage('GfG DSA: no topics loaded yet. Run "GFG: Refresh Topic List" to get started.', 'Refresh now')
            .then((choice) => {
            if (choice === 'Refresh now') {
                vscode.commands.executeCommand('gfgPractice.refresh');
            }
        });
    }
}
async function deactivate() {
    // Cache/progress are flushed to disk on every write; only the scraping
    // browser (if one was ever launched) needs an explicit shutdown.
    await (0, browserManager_1.disposeBrowser)();
}
//# sourceMappingURL=extension.js.map