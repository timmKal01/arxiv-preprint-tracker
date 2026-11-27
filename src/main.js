import { Actor, log } from 'apify';
import { fetchPapers } from './arxiv.js';

await Actor.init();

const input = (await Actor.getInput()) ?? {};
const { keyword, category, daysBack = 7, maxResults = 25 } = input;

/** Must match the event name configured in this Actor's pay-per-event pricing on Apify. */
const PAPER_SEARCH_EVENT = 'paper-search';

const endDate = new Date();
const startDate = new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000);

const search = { keyword: keyword ?? null, category: category ?? null, daysBack };

let papers = null;
try {
    papers = await fetchPapers({
        keyword,
        category,
        startDate,
        endDate,
        maxResults: Math.min(maxResults, 100),
    });
} catch (err) {
    // arXiv limits how often it answers, hardest on shared cloud IPs. Say so in one uncharged row instead of failing.
    log.warning(`arXiv couldn't be read: ${err.message}`);
    await Actor.pushData({
        rowType: 'error',
        ...search,
        error: `arXiv's API couldn't be read (${err.message}). arXiv limits how often it answers, so try again in a few minutes. Not charged.`,
    });
}

if (papers) {
    for (const paper of papers) {
        await Actor.pushData({ rowType: 'paper', ...paper });
    }
    if (papers.length === 0) {
        await Actor.pushData({
            rowType: 'note',
            ...search,
            note: `No papers matched in the last ${daysBack} days. Try a broader keyword or category, or raise daysBack.`,
        });
    }
    await Actor.charge({ eventName: PAPER_SEARCH_EVENT });
    log.info(`Pushed ${papers.length} paper(s)`);
}

await Actor.exit();
