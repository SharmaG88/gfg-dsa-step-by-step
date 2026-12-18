"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fetchProblemsForTopic = fetchProblemsForTopic;
const node_fetch_1 = __importDefault(require("node-fetch"));
const browserManager_1 = require("./browserManager");
const topicScraper_1 = require("./topicScraper");
const KNOWN_DIFFICULTIES = ['School', 'Basic', 'Easy', 'Medium', 'Hard'];
/**
 * Clicks the first "leaf" element (no element children) whose trimmed text
 * matches `matcher`, clicking its nearest clickable ancestor if the leaf
 * itself isn't one. Returns whether a match was found and clicked.
 *
 * This is done via a single page.evaluate() (not Puppeteer's element
 * handles) so it works purely off rendered text content - independent of
 * whatever CSS class names GfG's build happens to generate.
 */
async function clickByText(page, matcher) {
    return page.evaluate((matcherSrc) => {
        // eslint-disable-next-line no-new-func
        const matchFn = new Function('text', `return (${matcherSrc})(text);`);
        const all = Array.from(document.querySelectorAll('body *'));
        const target = all.find((el) => {
            if (!el.textContent || !matchFn(el.textContent.trim()))
                return false;
            return el.matches('button, [role="button"], a, li, [role="option"], [role="menuitem"]') ||
                !!el.closest('button, [role="button"], a, li, [role="option"], [role="menuitem"]');
        });
        if (!target)
            return false;
        const clickable = target.closest('button, [role="button"], a, li, [role="option"], [role="menuitem"]') ?? target;
        clickable.click();
        return true;
    }, matcher.toString());
}
async function clickTopicByPrefix(page, prefix) {
    return page.evaluate(async (topicPrefix) => {
        const search = document.querySelector('input[placeholder="Search topics..."]');
        if (search) {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
            setter?.call(search, topicPrefix);
            search.dispatchEvent(new Event('input', { bubbles: true }));
            await new Promise((resolve) => setTimeout(resolve, 150));
        }
        const candidates = Array.from(document.querySelectorAll('label[class*="DropdownItem"]'));
        const normalizeLabel = (text) => (text || '')
            .replace(/\(\s*\d+\s*\)\s*$/, '')
            .replace(/\s*\d+\s*Problems?\s*$/i, '')
            .trim()
            .toLowerCase();
        const target = candidates.find((el) => normalizeLabel(el.textContent) === topicPrefix) ||
            candidates.find((el) => el.textContent?.trim().toLowerCase().startsWith(topicPrefix));
        if (!target)
            return false;
        target.click();
        return true;
    }, prefix.toLowerCase());
}
async function switchToListView(page) {
    await page.evaluate(() => {
        const view = document.querySelector('[aria-label="List view"]');
        view?.click();
    });
    await page.waitForFunction(() => document.body.innerText.includes('STATUS') &&
        document.body.innerText.includes('PROBLEM')).catch(() => undefined);
}
async function waitForProblemRows(page, timeoutMs = 15000) {
    await page.waitForFunction(() => document.querySelectorAll('a[href*="/problems/"], [class*="problemRow"]').length > 0, { timeout: timeoutMs });
}
async function waitForRowsToChange(page, previousFirstTitle, timeoutMs = 15000) {
    await page.waitForFunction((previousTitle) => {
        const first = document.querySelector('[class*="problemRow"] [class*="problemNameText"]');
        return !!first && first.textContent?.trim() !== previousTitle;
    }, { timeout: timeoutMs }, previousFirstTitle);
}
async function scrollProblemList(page) {
    await page.mouse.wheel({ deltaY: 1400 });
    return page.evaluate(() => {
        const container = Array.from(document.querySelectorAll('[class*="infinite-scroll-component"]'))
            .find((element) => element.querySelector('[class*="problemRow"]'));
        if (container)
            container.scrollTop = container.scrollHeight;
        window.scrollTo(0, document.body.scrollHeight);
        return !!container || document.body.scrollHeight > window.innerHeight;
    });
}
async function extractRows(page, problemData, topicName) {
    return page.evaluate(() => {
        const anchors = Array.from(document.querySelectorAll('a[href*="/problems/"]'));
        const seen = new Set();
        const rows = [];
        for (const a of anchors) {
            const title = (a.textContent ?? '').trim();
            if (!title || seen.has(a.href))
                continue;
            seen.add(a.href);
            // Walk up a few levels to a row-like container to read difficulty/accuracy/etc.
            let container = a;
            for (let i = 0; i < 4 && container && container.parentElement; i++) {
                container = container.parentElement;
            }
            rows.push({ href: a.href, title, rowText: (container?.textContent ?? '').replace(/\s+/g, ' ').trim() });
        }
        // Newer Explore builds render rows as divs and navigate with React handlers.
        if (rows.length === 0) {
            for (const row of Array.from(document.querySelectorAll('[class*="problemRow"]'))) {
                const title = row.querySelector('[class*="problemNameText"]')?.textContent?.trim();
                if (!title)
                    continue;
                const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                rows.push({
                    href: `https://www.geeksforgeeks.org/problems/${slug}/0`,
                    title,
                    rowText: (row.textContent ?? '').replace(/\s+/g, ' ').trim()
                });
            }
        }
        return rows;
    }).then((rows) => rows.map((row) => {
        const data = problemData.get(row.title);
        return {
            ...row,
            href: data?.url ?? row.href,
            difficulty: data?.difficulty,
            accuracyPercent: data?.accuracyPercent
        };
    }).filter((row) => {
        const data = problemData.get(row.title);
        return !data?.tags || data.tags.some((tag) => tag.toLowerCase() === topicName.toLowerCase());
    }));
}
function parseDifficulty(rowText) {
    const found = KNOWN_DIFFICULTIES.find((d) => new RegExp(`\\b${d}\\b`, 'i').test(rowText));
    return found ?? 'Easy';
}
function parseAccuracy(rowText) {
    const match = rowText.match(/(\d+(?:\.\d+)?)\s*%/);
    return match ? parseFloat(match[1]) : undefined;
}
function slugFromUrl(url) {
    const match = url.match(/\/problems\/([^/]+)/);
    return match ? match[1] : url;
}
async function tryAdvanceToNextPage(page, currentFirstHref) {
    const clicked = await clickByText(page, (t) => t === 'Next' || t === '>' || t === '›' || t === '»');
    if (!clicked)
        return false;
    try {
        await page.waitForFunction((prevHref) => {
            const first = document.querySelector('a[href*="/problems/"]');
            return !!first && first.href !== prevHref;
        }, { timeout: 8000 }, currentFirstHref);
        return true;
    }
    catch {
        return false; // "Next" existed but nothing changed - likely already the last page
    }
}
function normalizeTagName(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '');
}
const TOPIC_TAG_ALIASES = {
    hashing: ['hashing', 'hash'],
    twopointers: ['twopointers', 'twopointer', 'twopointeralgorithm'],
    slidingwindow: ['slidingwindow'],
    segmenttree: ['segmenttree'],
    binarysearchtree: ['binarysearchtree', 'bst']
};
function matchesTopicTag(tags, topicName) {
    if (!tags || tags.length === 0)
        return true;
    const normTopic = normalizeTagName(topicName);
    const accepted = new Set(TOPIC_TAG_ALIASES[normTopic] ?? [normTopic]);
    return tags.some((tag) => accepted.has(normalizeTagName(tag)));
}
/**
 * Loads every problem under a given topic by rendering GfG's /explore
 * page, opening the Topic filter, selecting `topicName`, and paging
 * through results. This is the "expensive" scrape in this extension -
 * only triggered the first time the user expands that topic in the
 * sidebar (and then cached).
 */
// GfG's /explore/dsa-step-by-step page no longer loads
// /api/vr/problems/?..., so the page scrape finds nothing. Ask the public problems
// API for the topic directly; fall back to the old page scrape if that returns nothing.
async function fetchProblemsViaApi(topicName) {
    const problems = [];
    const seen = new Set();
    let pagesLoaded = 0;
    for (let pageNumber = 1; pageNumber <= 60; pageNumber++) {
        const url = 'https://practiceapi.geeksforgeeks.org/api/vr/problems/?pageMode=explore&sortBy=submissions' +
            `&page=${pageNumber}&category=${encodeURIComponent(topicName)}`;
        const payload = await (0, node_fetch_1.default)(url, {
            headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }
        }).then((response) => response.ok ? response.json() : null).catch(() => null);
        const results = payload?.results ?? [];
        if (results.length === 0)
            break;
        pagesLoaded = pageNumber;
        for (const result of results) {
            if (!result?.problem_name || !result?.problem_url || seen.has(result.problem_url))
                continue;
            seen.add(result.problem_url);
            problems.push({
                id: slugFromUrl(result.problem_url),
                title: result.problem_name,
                url: result.problem_url,
                difficulty: KNOWN_DIFFICULTIES.find((d) => d.toLowerCase() === String(result.difficulty ?? '').toLowerCase()) ?? 'Easy',
                tags: [topicName],
                accuracyPercent: typeof result.accuracy === 'string' ? parseFloat(result.accuracy.replace('%', '')) : undefined
            });
        }
        if (results.length < 30)
            break;
    }
    return { problems, pagesLoaded };
}
async function fetchProblemsForTopic(topicName, maxPages, expectedCount = Number.POSITIVE_INFINITY) {
    const viaApi = await fetchProblemsViaApi(topicName).catch(() => ({ problems: [], pagesLoaded: 0 }));
    if (viaApi.problems.length > 0)
        return viaApi;
    return (0, browserManager_1.withPage)(async (page) => {
        const problemData = new Map();
        const categoryProblemData = new Map();
        const apiResponseTasks = [];
        page.on('response', (response) => {
            if (!response.url().includes('/api/vr/problems/?'))
                return;
            const isCategoryFiltered = response.url().includes('categoryId') || response.url().includes('category=');
            apiResponseTasks.push(response.json().then((payload) => {
                for (const result of payload?.results ?? []) {
                    if (result?.problem_name && result?.problem_url) {
                        const entry = {
                            url: result.problem_url,
                            difficulty: KNOWN_DIFFICULTIES.find((difficulty) => difficulty.toLowerCase() === String(result.difficulty ?? '').toLowerCase()),
                            accuracyPercent: typeof result.accuracy === 'string'
                                ? parseFloat(result.accuracy.replace('%', ''))
                                : undefined,
                            tags: Array.isArray(result.tags?.topic_tags) ? result.tags.topic_tags : undefined
                        };
                        problemData.set(result.problem_name, entry);
                        if (isCategoryFiltered) {
                            categoryProblemData.set(result.problem_name, entry);
                        }
                    }
                }
            }).catch(() => undefined));
        });
        await page.goto(topicScraper_1.EXPLORE_URL, { waitUntil: 'networkidle2', timeout: 30000 });
        await switchToListView(page);
        const openedFilter = await clickByText(page, (t) => t.toLowerCase() === 'topic');
        if (!openedFilter) {
            return {
                problems: [],
                pagesLoaded: 0,
                warning: 'Could not find the "Topic" filter control on the page - GfG may have changed their UI. ' +
                    'Try gfgPractice.headlessBrowser: false in Settings to watch what the scraper sees.'
            };
        }
        const filteredResponse = page.waitForResponse((response) => response.url().includes('/api/vr/problems/?') && (response.url().includes('categoryId') || response.url().includes('category=')), { timeout: 15000 }).catch(() => undefined);
        const selectedTopic = await clickTopicByPrefix(page, topicName);
        if (!selectedTopic) {
            return {
                problems: [],
                pagesLoaded: 0,
                warning: `Could not find "${topicName}" in the Topic filter dropdown - it may have been renamed on GfG's site.`
            };
        }
        const previousFirstTitle = await page.evaluate(() => document.querySelector('[class*="problemRow"] [class*="problemNameText"]')?.textContent?.trim() ?? '');
        // Do not click the "All Problems" heading here: on the current Explore page
        // it is also a navigation/filter control and can clear the selected topic.
        // The dropdown closes on selection; wait for the old rows to be replaced.
        await waitForProblemRows(page).catch(() => undefined);
        if (previousFirstTitle) {
            await waitForRowsToChange(page, previousFirstTitle).catch(() => undefined);
        }
        const categoryResponse = await filteredResponse;
        await new Promise((resolve) => setTimeout(resolve, 1000));
        await Promise.allSettled(apiResponseTasks);
        let pagesLoaded = 1;
        if (categoryResponse) {
            const categoryUrl = new URL(categoryResponse.url());
            const pageLimit = Number.isFinite(expectedCount)
                ? Math.max(maxPages, Math.ceil(expectedCount / 15) + 1)
                : Math.max(1, maxPages);
            for (let pageNumber = 1; pageNumber <= pageLimit; pageNumber++) {
                categoryUrl.searchParams.set('page', String(pageNumber));
                const payload = await (0, node_fetch_1.default)(categoryUrl.toString(), {
                    headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }
                }).then((response) => response.ok ? response.json() : null).catch(() => null);
                const results = payload?.results ?? [];
                if (results.length === 0)
                    break;
                for (const result of results) {
                    if (!result?.problem_name || !result?.problem_url)
                        continue;
                    categoryProblemData.set(result.problem_name, {
                        url: result.problem_url,
                        difficulty: KNOWN_DIFFICULTIES.find((difficulty) => difficulty.toLowerCase() === String(result.difficulty ?? '').toLowerCase()),
                        accuracyPercent: typeof result.accuracy === 'string'
                            ? parseFloat(result.accuracy.replace('%', ''))
                            : undefined,
                        tags: Array.isArray(result.tags?.topic_tags) ? result.tags.topic_tags : undefined
                    });
                }
                pagesLoaded = pageNumber;
            }
        }
        await Promise.allSettled(apiResponseTasks);
        const sourceEntries = categoryProblemData.size > 0
            ? Array.from(categoryProblemData.entries())
            : Array.from(problemData.entries()).filter(([, data]) => matchesTopicTag(data.tags, topicName));
        const problems = sourceEntries
            .slice(0, expectedCount)
            .map(([title, data]) => ({
            id: slugFromUrl(data.url),
            title,
            url: data.url,
            difficulty: data.difficulty ?? 'Easy',
            tags: [topicName],
            accuracyPercent: data.accuracyPercent
        }));
        return { problems, pagesLoaded };
    });
}
//# sourceMappingURL=problemListScraper.js.map