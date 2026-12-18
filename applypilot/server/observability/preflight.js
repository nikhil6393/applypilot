import { getDb, initDb } from '../store/db.js';
import { assertSafeUrl } from '../security/ssrf.js';
import { evaluateResumeAts } from '../scoring/ats-scorer.js';
import {
    validateJobPosting,
    validateAndFilterJobs,
    filterJobsByCriteria,
} from '../scrape/validator.js';
import {
    buildAllScrapers,
    filterJobsByTimeWindow,
    normalizeScraperSource,
} from '../routes/jobs.js';

const UI_PLATFORM_OPTIONS = [
    'LinkedIn', 'Internshala', 'Unstop', 'SimplifyJobs',
    'Greenhouse', 'Lever', 'Ashby', 'SmartRecruiters', 'YC Startups',
    'RemoteOK', 'Remotive', 'Arbeitnow', 'WeWorkRemotely', 'Himalayas',
    'Jobicy', 'Working Nomads',
];

let lastPreflightReport = null;

export function getLastPreflightReport() {
    return lastPreflightReport;
}

function runFilterChecks() {
    const now = Date.now();
    const h2 = new Date(now - 2 * 3600_000).toISOString();
    const d3 = new Date(now - 3 * 86400_000).toISOString();

    const internJob = {
        id: 'pf_intern_1', title: 'Software Engineer Intern', company: 'Razorpay',
        url: 'https://boards.greenhouse.io/razorpay/jobs/123456', applyUrl: 'https://boards.greenhouse.io/razorpay/jobs/123456',
        source: 'greenhouse', location: 'Bengaluru, India', remote: false, isInternship: true,
        employmentType: 'internship', postedAt: h2, eligibleBatches: ['2028'],
    };
    const remoteJob = {
        id: 'pf_remote_1', title: 'Full Stack Engineer', company: 'GitLab',
        url: 'https://boards.greenhouse.io/gitlab/jobs/234567', applyUrl: 'https://boards.greenhouse.io/gitlab/jobs/234567',
        source: 'company_career', location: 'Remote', remote: true, isInternship: false,
        employmentType: 'full-time', postedAt: h2,
    };
    const seniorManagerJob = {
        id: 'pf_mgr_1', title: 'Engineering Manager - Backend', company: 'Meesho',
        url: 'https://jobs.lever.co/meesho/345678', applyUrl: 'https://jobs.lever.co/meesho/345678',
        source: 'lever', location: 'Bengaluru, India', remote: false, isInternship: false,
        employmentType: 'full-time', postedAt: d3,
    };
    const usOnlyJob = {
        id: 'pf_us_1', title: 'Software Engineer', company: 'AcmeUS',
        url: 'https://boards.greenhouse.io/acme/jobs/456789', applyUrl: 'https://boards.greenhouse.io/acme/jobs/456789',
        source: 'greenhouse', location: 'Austin, TX, USA', remote: false, isInternship: false,
        employmentType: 'full-time', postedAt: h2,
    };
    const hybridOldJob = {
        id: 'pf_hyb_1', title: 'Software Engineer', company: 'CRED',
        url: 'https://jobs.lever.co/cred/567890', applyUrl: 'https://jobs.lever.co/cred/567890',
        source: 'lever', location: 'Bengaluru (Hybrid)', remote: false, isHybrid: true,
        employmentType: 'full-time', postedAt: d3, eligibleBatches: ['2025'],
    };

    const corpus = [internJob, remoteJob, seniorManagerJob, usOnlyJob, hybridOldJob];
    const checks = [
        {
            name: 'role_intern',
            pass: () => {
                const res = filterJobsByCriteria(corpus, { query: 'Software Engineer Intern', internshipsOnly: true });
                return res.some((j) => j.id === 'pf_intern_1') && !res.some((j) => j.id === 'pf_remote_1') && !res.some((j) => j.id === 'pf_mgr_1');
            },
        },
        {
            name: 'role_fulltime',
            pass: () => {
                const res = filterJobsByCriteria(corpus, { query: 'Software Engineer', jobType: 'fulltime' });
                return res.some((j) => j.id === 'pf_remote_1') && !res.some((j) => j.id === 'pf_intern_1');
            },
        },
        {
            name: 'location_india_and_remote',
            pass: () => {
                const res = filterJobsByCriteria(corpus, { query: 'Software Engineer', location: 'India' });
                return res.some((j) => j.id === 'pf_intern_1') && res.some((j) => j.id === 'pf_remote_1') && !res.some((j) => j.id === 'pf_us_1');
            },
        },
        {
            name: 'location_worldwide',
            pass: () => {
                const res = filterJobsByCriteria(corpus, { query: 'Software Engineer', location: 'Worldwide' });
                return res.some((j) => j.id === 'pf_us_1') && res.some((j) => j.id === 'pf_intern_1');
            },
        },
        {
            name: 'workplace_remote_hybrid_onsite',
            pass: () => {
                const r = filterJobsByCriteria(corpus, { workplaceType: 'remote' });
                const h = filterJobsByCriteria(corpus, { workplaceType: 'hybrid' });
                const o = filterJobsByCriteria(corpus, { workplaceType: 'onsite' });
                return r.some((j) => j.id === 'pf_remote_1') && !r.some((j) => j.id === 'pf_intern_1')
                    && h.some((j) => j.id === 'pf_hyb_1')
                    && o.some((j) => j.id === 'pf_intern_1') && !o.some((j) => j.id === 'pf_remote_1');
            },
        },
        {
            name: 'batch_year_2028',
            pass: () => {
                const res = filterJobsByCriteria([internJob, hybridOldJob], { batchYear: '2028' });
                return res.some((j) => j.id === 'pf_intern_1') && !res.some((j) => j.id === 'pf_hyb_1');
            },
        },
        {
            name: 'time_window_24h',
            pass: () => {
                const res = filterJobsByTimeWindow(corpus, '24h');
                return res.some((j) => j.id === 'pf_intern_1') && !res.some((j) => j.id === 'pf_mgr_1') && !res.some((j) => j.id === 'pf_hyb_1');
            },
        },
        {
            name: 'time_window_7d',
            pass: () => {
                const res = filterJobsByTimeWindow(corpus, '7d');
                return res.some((j) => j.id === 'pf_intern_1') && res.some((j) => j.id === 'pf_hyb_1');
            },
        },
    ];

    return checks.map((c) => {
        try {
            const ok = Boolean(c.pass());
            return { name: c.name, ok };
        } catch (err) {
            return { name: c.name, ok: false, error: err.message };
        }
    });
}

async function runCoreChecks() {
    const results = [];

    // 1. Database connectivity
    try {
        try { initDb(); } catch {}
        getDb().prepare('SELECT 1').get();
        results.push({ name: 'sqlite_database', ok: true });
    } catch (err) {
        results.push({ name: 'sqlite_database', ok: false, error: err.message });
    }

    // 2. ATS Resume Scorer
    try {
        const res = evaluateResumeAts({
            name: 'Test Candidate',
            contact: { email: 'test@example.com', phone: '9999999999' },
            experience: [{ role: 'Intern', company: 'Acme', bullets: ['Engineered API reducing latency by 40%'] }],
            skills: ['JavaScript', 'React', 'Node.js'],
        });
        const score = res?.details?.overallScore;
        results.push({ name: 'ats_scorer', ok: Number.isFinite(score) && score >= 0 && score <= 100 });
    } catch (err) {
        results.push({ name: 'ats_scorer', ok: false, error: err.message });
    }

    // 3. Anti-Hallucination Validator
    try {
        const filtered = validateAndFilterJobs([
            { title: 'Software Engineer', company: 'Tech Company', url: 'https://www.naukri.com/job-listings-software-engineer-intern-zomato', source: 'naukri' },
            { title: 'Backend Engineer', company: 'Cloudflare', url: 'https://boards.greenhouse.io/cloudflare/jobs/987654', source: 'greenhouse' },
        ]);
        const ok = filtered.length === 1 && filtered[0].company === 'Cloudflare' && filtered[0].applicantCount === undefined;
        results.push({ name: 'anti_hallucination_validator', ok });
    } catch (err) {
        results.push({ name: 'anti_hallucination_validator', ok: false, error: err.message });
    }

    // 4. SSRF Protection
    try {
        let blockedLocal = false;
        let blockedMeta = false;
        try { await assertSafeUrl('http://127.0.0.1:3000/test'); } catch { blockedLocal = true; }
        try { await assertSafeUrl('http://169.254.169.254/latest/meta-data/'); } catch { blockedMeta = true; }
        results.push({ name: 'ssrf_guard', ok: blockedLocal && blockedMeta });
    } catch (err) {
        results.push({ name: 'ssrf_guard', ok: false, error: err.message });
    }

    return results;
}

async function runPlatformChecks({ live = false } = {}) {
    const scrapers = buildAllScrapers({
        enrichedQuery: 'engineer',
        location: '',
        timeWindow: '7d',
        internshipsOnly: false,
        jobType: 'any',
    });
    const byKey = new Map(scrapers.map((s) => [s.key, s]));

    // Verify every UI dropdown label maps to an active scraper
    const uiMappings = UI_PLATFORM_OPTIONS.map((label) => {
        const mappedKey = normalizeScraperSource(label);
        const found = byKey.has(mappedKey);
        return { label, mappedKey, ok: found };
    });

    // Verify every registered scraper has a valid source tag and passes validator contract
    const platformContracts = scrapers.map((s) => {
        const check = validateJobPosting({
            id: `pf_${s.key}_1`,
            title: 'Software Engineer',
            company: 'Acme Tech',
            url: `https://boards.greenhouse.io/acme/jobs/123456`,
            applyUrl: `https://boards.greenhouse.io/acme/jobs/123456`,
            source: s.sourceTag || s.key,
            location: 'Bengaluru, India',
        });
        return { key: s.key, name: s.name, ok: Boolean(check.valid && typeof s.fn === 'function') };
    });

    let liveResults = null;
    if (live) {
        liveResults = [];
        for (let i = 0; i < scrapers.length; i += 6) {
            const batch = scrapers.slice(i, i + 6);
            const batchOut = await Promise.all(batch.map(async (s) => {
                const t0 = Date.now();
                try {
                    const jobs = await Promise.race([
                        s.fn(),
                        new Promise((_, rej) => setTimeout(() => rej(new Error('timeout (>14s)')), 14000)),
                    ]);
                    const rawArr = Array.isArray(jobs) ? jobs : [];
                    const u24 = filterJobsByTimeWindow(validateAndFilterJobs(rawArr), '24h');
                    return {
                        key: s.key,
                        name: s.name,
                        ok: true,
                        rawCount: rawArr.length,
                        under24hCount: u24.length,
                        durationMs: Date.now() - t0,
                    };
                } catch (err) {
                    return {
                        key: s.key,
                        name: s.name,
                        ok: false,
                        rawCount: 0,
                        under24hCount: 0,
                        durationMs: Date.now() - t0,
                        error: err.message,
                    };
                }
            }));
            liveResults.push(...batchOut);
        }
    }

    return { uiMappings, platformContracts, liveResults };
}

/**
 * Runs complete startup & on-demand verification across core subsystems, all filters, and all platforms.
 */
export async function runPreflightChecks({ live = false } = {}) {
    const startedAt = new Date().toISOString();
    const t0 = Date.now();
    const [core, filters, platforms] = await Promise.all([
        runCoreChecks(),
        Promise.resolve(runFilterChecks()),
        runPlatformChecks({ live }),
    ]);

    const coreOk = core.every((c) => c.ok);
    const filtersOk = filters.every((f) => f.ok);
    const mappingsOk = platforms.uiMappings.every((m) => m.ok);
    const contractsOk = platforms.platformContracts.every((p) => p.ok);
    const ok = coreOk && filtersOk && mappingsOk && contractsOk;

    const report = {
        ok,
        startedAt,
        durationMs: Date.now() - t0,
        summary: {
            core: `${core.filter((c) => c.ok).length}/${core.length}`,
            filters: `${filters.filter((f) => f.ok).length}/${filters.length}`,
            uiPlatformMappings: `${platforms.uiMappings.filter((m) => m.ok).length}/${platforms.uiMappings.length}`,
            platformContracts: `${platforms.platformContracts.filter((p) => p.ok).length}/${platforms.platformContracts.length}`,
            ...(platforms.liveResults
                ? {
                    liveReachable: `${platforms.liveResults.filter((r) => r.ok).length}/${platforms.liveResults.length}`,
                    liveWith24hJobs: platforms.liveResults.filter((r) => r.under24hCount > 0).length,
                }
                : {}),
        },
        core,
        filters,
        platforms,
    };

    lastPreflightReport = report;
    return report;
}
