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
exports.ProgressStore = void 0;
const vscode = __importStar(require("vscode"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const PROGRESS_FILE_NAME = 'gfg-practice-progress.json';
/**
 * Tracks per-problem status entirely on the user's machine. Since the MVP
 * has no authenticated session with GfG, we cannot know the *real*
 * server-side verdict of a submission - "solved" here means "the user
 * told us they solved it" (via the Mark as Solved action), and
 * "attempted" is set automatically the first time they run code against
 * a problem's sample cases.
 */
class ProgressStore {
    constructor(context) {
        this.entries = {};
        this._onDidChange = new vscode.EventEmitter();
        this.onDidChange = this._onDidChange.event;
        this.filePath = path.join(context.globalStorageUri.fsPath, PROGRESS_FILE_NAME);
    }
    async load() {
        try {
            const raw = await fs.promises.readFile(this.filePath, 'utf-8');
            this.entries = JSON.parse(raw);
        }
        catch {
            this.entries = {};
        }
    }
    async persist() {
        await fs.promises.mkdir(path.dirname(this.filePath), { recursive: true });
        await fs.promises.writeFile(this.filePath, JSON.stringify(this.entries, null, 2), 'utf-8');
        this._onDidChange.fire();
    }
    get(problemId) {
        return this.entries[problemId] ?? { problemId, status: 'unsolved' };
    }
    getStatus(problemId) {
        return this.get(problemId).status;
    }
    async recordAttempt(problemId, language) {
        const existing = this.get(problemId);
        this.entries[problemId] = {
            ...existing,
            status: existing.status === 'solved' ? 'solved' : 'attempted',
            lastLanguage: language,
            lastRunAt: Date.now()
        };
        await this.persist();
    }
    async markSolved(problemId) {
        const existing = this.get(problemId);
        this.entries[problemId] = { ...existing, status: 'solved', markedSolvedAt: Date.now() };
        await this.persist();
    }
    async markManySolved(problemIds) {
        const now = Date.now();
        let changed = 0;
        for (const problemId of problemIds || []) {
            if (!problemId)
                continue;
            const existing = this.get(problemId);
            if (existing.status === 'solved')
                continue;
            this.entries[problemId] = { ...existing, status: 'solved', markedSolvedAt: now };
            changed += 1;
        }
        if (changed > 0) {
            await this.persist();
        }
        return changed;
    }
    async markUnsolved(problemId) {
        const existing = this.get(problemId);
        this.entries[problemId] = { ...existing, status: 'attempted', markedSolvedAt: undefined };
        await this.persist();
    }
    allEntries() {
        return this.entries;
    }
    // --- Favourites (kept on the same entry so they travel with progress) ---
    isFavorite(problemId) {
        return Boolean(this.entries[problemId]?.favorite);
    }
    /** `summary` needs id, title, url, difficulty so the Favourites list works before its topic is loaded. */
    async setFavorite(summary, on) {
        const existing = this.get(summary.id);
        if (on) {
            this.entries[summary.id] = {
                ...existing,
                favorite: {
                    title: summary.title,
                    url: summary.url,
                    difficulty: summary.difficulty,
                    tags: Array.isArray(summary.tags) ? summary.tags.slice(0, 5) : [],
                    addedAt: Date.now()
                }
            };
        }
        else if (this.entries[summary.id]) {
            const { favorite, ...rest } = this.entries[summary.id];
            void favorite;
            this.entries[summary.id] = rest;
        }
        await this.persist();
    }
    favorites() {
        return Object.entries(this.entries)
            .filter(([, entry]) => entry && entry.favorite)
            .sort((a, b) => (a[1].favorite.addedAt || 0) - (b[1].favorite.addedAt || 0))
            .map(([id, entry]) => ({
            id,
            title: entry.favorite.title || id,
            url: entry.favorite.url || `https://www.geeksforgeeks.org/problems/${id}/1`,
            difficulty: entry.favorite.difficulty || 'Easy',
            tags: entry.favorite.tags || []
        }));
    }
}
exports.ProgressStore = ProgressStore;
//# sourceMappingURL=progressStore.js.map