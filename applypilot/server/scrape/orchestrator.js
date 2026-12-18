import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { upsertJob, upsertJobsBatch, pruneExpiredJobs } from '../store/jobs.js';
import { linkedinRealtime } from './linkedin-realtime.js';
import { scrapeWorkingNomads } from './workingnomads.js';
import { greenhouse } from './greenhouse.js';
import { lever } from './lever.js';
import { ashby } from './ashby.js';
import { freehire } from './freehire.js';
import { remotive } from './remotive.js';
import { himalayas } from './himalayas.js';
import { jobicy } from './jobicy.js';
import { remoteok } from './remoteok.js';
import { arbeitnow } from './arbeitnow.js';
import { weworkremotely } from './weworkremotely.js';
import { yc } from './yc.js';
import { internshala } from './internshala.js';
import { unstop } from './unstop.js';
import { simplifyJobs } from './simplify-jobs.js';
import { linkedinSearchDork } from './linkedin-dork.js';
import { naukri } from './naukri.js';
import { smartrecruiters } from './smartrecruiters.js';
import { glassdoor } from './glassdoor.js';
import { config } from '../config.js';
import { filterJobsForRequest } from './normalize.js';
import { scrapeCache } from './cache.js';
const ALL_SCRAPERS = {
    linkedin: linkedinRealtime,
    workingnomads: scrapeWorkingNomads,
    greenhouse,
    lever,
    ashby,
    smartrecruiters,
    glassdoor,
    freehire,
    remotive,
    himalayas,
    jobicy,
    remoteok,
    arbeitnow,
    weworkremotely,
    yc,
    internshala,
    unstop,
    simplify_jobs: simplifyJobs,
    naukri,
    linkedin_dork: linkedinSearchDork,
    manual: async () => [],
};
const DEFAULT_SOURCES = [
    'linkedin',
    'greenhouse',
    'lever',
    'ashby',
    'smartrecruiters',
    'glassdoor',
    'remoteok',
    'weworkremotely',
    'yc',
    'remotive',
    'himalayas',
    'internshala',
    'unstop',
    'simplify_jobs',
    'naukri',
    'arbeitnow',
    'jobicy',
];
class ScrapeOrchestrator extends EventEmitter {
    timer = null;
    running = false;
    currentIntervalMs = 3 * 60 * 1000; // 3 minute background cycle
    lastRunAt = null;
    totalRuns = 0;
    totalDiscovered = 0;
    circuitBreakers = new Map(); // source -> { failures: number, coolUntil: number }

    start(intervalMs) {
        if (intervalMs && intervalMs > 10000) {
            this.currentIntervalMs = intervalMs;
        }
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
        // Auto-prune stale jobs (>60 days) to prevent disk exhaustion
        try {
            pruneExpiredJobs(60);
        } catch { }
        // Schedule periodic background scraper
        this.timer = setInterval(() => {
            this.scrapeOnce({})
                .then((summary) => {
                    this.emit('background_cycle', summary);
                })
                .catch((e) => console.warn('[scrape] background interval failed:', e.message));
        }, this.currentIntervalMs);
    }
    stop() {
        if (this.timer)
            clearInterval(this.timer);
        this.timer = null;
    }
    isRunning() {
        return this.running;
    }
    getStatus() {
        return {
            running: this.running,
            backgroundActive: this.timer !== null,
            intervalMs: this.currentIntervalMs,
            lastRunAt: this.lastRunAt,
            totalRuns: this.totalRuns,
            totalDiscovered: this.totalDiscovered,
            activeSources: DEFAULT_SOURCES,
            cacheStats: scrapeCache.getStats(),
            circuitBreakers: Object.fromEntries(this.circuitBreakers.entries()),
        };
    }
    async scrapeOnce(req) {
        if (this.running) {
            return {
                startedAt: new Date().toISOString(),
                finishedAt: new Date().toISOString(),
                totalFound: 0,
                newJobs: 0,
                perSource: {},
            };
        }
        this.running = true;
        try {
            this.lastRunAt = new Date().toISOString();
            this.totalRuns++;
            const startedAt = this.lastRunAt;
            const sources = (req.sources && req.sources.length > 0 ? req.sources : DEFAULT_SOURCES).filter((s) => s !== 'manual');
            const perSource = {};
            let totalFound = 0;
            let newJobs = 0;
            const queue = sources.slice();
            const workers = [];
            // Enhanced concurrency up to 10 for 2x faster multi-source collection
            const concurrency = Math.max(1, Math.min(10, config.scrapeConcurrency || 8));
            const runOne = async (source) => {
                const fn = ALL_SCRAPERS[source];
                if (!fn)
                    return;
                const stat = { found: 0, new: 0 };

                // Check Admin Forced Trip or In-Memory Circuit Breaker
                let forcedTrip = false;
                try {
                    const adminConfigPath = path.join(process.cwd(), 'data', 'admin_config.json');
                    if (fs.existsSync(adminConfigPath)) {
                        const raw = JSON.parse(fs.readFileSync(adminConfigPath, 'utf8'));
                        if (raw?.circuitBreakers?.[source]?.forcedTrip) {
                            forcedTrip = true;
                        }
                    }
                } catch { }

                if (forcedTrip) {
                    stat.error = `Circuit administratively tripped via Admin Portal`;
                    perSource[source] = stat;
                    return;
                }

                const cb = this.circuitBreakers.get(source);
                if (cb && cb.coolUntil > Date.now()) {
                    stat.error = `Circuit open (cooling down until ${new Date(cb.coolUntil).toLocaleTimeString()})`;
                    perSource[source] = stat;
                    return;
                }

                const cacheKey = scrapeCache.generateKey(source, req);
                try {
                    // Fast path: Check in-memory TTL cache first
                    const cached = scrapeCache.get(cacheKey);
                    let jobs;
                    if (cached && cached.length > 0) {
                        jobs = cached;
                    }
                    else {
                        const timeoutMs = Math.max(25000, config.scrapeTimeoutMs || 25000);
                        const abortCtrl = new AbortController();
                        const timeoutTimer = setTimeout(() => abortCtrl.abort(new Error(`timeout after ${timeoutMs}ms`)), timeoutMs);
                        try {
                            jobs = await fn({ ...req, signal: abortCtrl.signal });
                            if (Array.isArray(jobs) && jobs.length > 0) {
                                scrapeCache.set(cacheKey, jobs);
                            }
                        } finally {
                            clearTimeout(timeoutTimer);
                        }
                    }
                    const matchingJobs = filterJobsForRequest(jobs || [], req);
                    stat.found = matchingJobs.length;
                    if (matchingJobs.length > 0) {
                        for (const j of matchingJobs) {
                            if (!j.id)
                                j.id = randomUUID();
                            if (!j.fetchedAt)
                                j.fetchedAt = new Date().toISOString();
                        }
                        const batchResult = upsertJobsBatch(matchingJobs);
                        stat.new = batchResult.insertedCount;
                        this.totalDiscovered += batchResult.insertedCount;
                        if (batchResult.insertedCount > 0) {
                            for (const j of matchingJobs) {
                                this.emit('new', j);
                            }
                        }
                    }
                    // Successful run: Reset any previous failure counter
                    this.circuitBreakers.delete(source);
                }
                catch (err) {
                    stat.error = err.message;
                    const current = this.circuitBreakers.get(source) || { failures: 0, coolUntil: 0 };
                    current.failures += 1;
                    if (current.failures >= 3) {
                        current.coolUntil = Date.now() + 10 * 60 * 1000; // 10 minutes cooling down
                    }
                    this.circuitBreakers.set(source, current);
                }
                finally {
                    perSource[source] = stat;
                }
            };
            for (let i = 0; i < concurrency; i++) {
                workers.push((async () => {
                    while (queue.length > 0) {
                        const s = queue.shift();
                        await runOne(s);
                    }
                })());
            }
            await Promise.all(workers);
            for (const s of sources)
                totalFound += perSource[s]?.found ?? 0;
            for (const s of sources)
                newJobs += perSource[s]?.new ?? 0;
            const summary = {
                startedAt,
                finishedAt: new Date().toISOString(),
                totalFound,
                newJobs,
                perSource,
            };
            this.emit('summary', summary);
            return summary;
        } finally {
            this.running = false;
        }
    }
}
export const scrapeOrchestrator = new ScrapeOrchestrator();
