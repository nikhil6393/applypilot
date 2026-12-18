import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import { assertSafeUrl } from '../security/ssrf.js';
import { htmlToCleanMarkdown } from './clean-description.js';
import { enrichJobMetadata } from './metadata-extractor.js';
import { resolveCompanyLogo } from './logo-resolver.js';
import { scrapeCache } from './cache.js';
import { isJobLocationMatch } from './geo-resolver.js';

const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36';

// Seeded multi-sector company career domains (Enterprise, MNC, Indian Corporates, Tech Startups)
export const SEEDED_CAREER_DOMAINS = [
    { company: 'Stripe', url: 'https://stripe.com/jobs/search' },
    { company: 'Razorpay', url: 'https://razorpay.com/jobs/' },
    { company: 'Postman', url: 'https://www.postman.com/company/careers/' },
    { company: 'Zerodha', url: 'https://zerodha.com/careers/' },
    { company: 'BrowserStack', url: 'https://www.browserstack.com/careers' },
    { company: 'Zoho', url: 'https://www.zoho.com/careers/' },
    { company: 'Atlassian', url: 'https://www.atlassian.com/company/careers/all-jobs' },
    { company: 'Shopify', url: 'https://www.shopify.com/careers' },
    { company: 'Cloudflare', url: 'https://www.cloudflare.com/careers/jobs/' },
    { company: 'GitLab', url: 'https://about.gitlab.com/jobs/' },
];

const VERIFIED_ATS_HOSTS = [
    'greenhouse.io', 'lever.co', 'ashbyhq.com', 'myworkdayjobs.com',
    'smartrecruiters.com', 'workable.com', 'bamboohr.com', 'recruitee.com',
    'darwinbox.in', 'zohorecruit.com', 'kekahire.com', 'icims.com', 'taleo.net',
];

const CLOSED_JOB_RE = /\b(no longer accepting applications|position has been filled|job (?:is )?(?:closed|expired)|this role is no longer open)\b/i;
const NAV_LINK_RE = /\b(about us|our culture|benefits|perks|privacy|terms|cookie|login|sign in|blog|faq|home|contact|diversity|students? home|all jobs|view all)\b/i;
const JOB_LINK_RE = /\/(jobs?|careers?|openings?|positions?|roles?|requisition|apply)\b/i;

function stableId(url) {
    return `career_${createHash('sha1').update(url).digest('hex').slice(0, 16)}`;
}

function getRootDomain(hostname) {
    const parts = hostname.toLowerCase().replace(/^www\./, '').split('.');
    return parts.length >= 2 ? parts.slice(-2).join('.') : hostname.toLowerCase();
}

function isAllowedJobUrl(candidateUrl, companyRootDomain) {
    try {
        const parsed = new URL(candidateUrl);
        if (!['http:', 'https:'].includes(parsed.protocol)) return false;
        const host = parsed.hostname.toLowerCase();
        if (getRootDomain(host) === companyRootDomain) return true;
        return VERIFIED_ATS_HOSTS.some((ats) => host === ats || host.endsWith(`.${ats}`));
    } catch {
        return false;
    }
}

async function safeFetchText(targetUrl, timeoutMs = 4500, init = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        await assertSafeUrl(targetUrl);
        const res = await fetch(targetUrl, {
            ...init,
            headers: {
                'User-Agent': USER_AGENT,
                Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
                ...(init.headers || {}),
            },
            signal: controller.signal,
            redirect: 'follow',
        });
        if (res.url) await assertSafeUrl(res.url);
        if (!res.ok) return null;
        return { text: await res.text(), finalUrl: res.url || targetUrl };
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

function normalizeCandidateUrl(input) {
    const trimmed = String(input || '').trim();
    if (!trimmed) return null;
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error('Invalid protocol');
    return parsed.toString();
}

/**
 * Resolve a company root domain or career URL to an active career page HTML.
 */
export async function discoverCareerPage(domainOrUrl) {
    const normalized = normalizeCandidateUrl(domainOrUrl);
    if (!normalized) return null;
    const parsed = new URL(normalized);
    const baseOrigin = `${parsed.protocol}//${parsed.host}`;
    const candidates = parsed.pathname && parsed.pathname !== '/'
        ? [normalized]
        : [
            `${baseOrigin}/careers`,
            `${baseOrigin}/jobs`,
            `${baseOrigin}/about/careers`,
            `${baseOrigin}/join-us`,
            normalized,
        ];

    for (const candidate of candidates) {
        const fetched = await safeFetchText(candidate, 4000);
        if (fetched && fetched.text && fetched.text.length > 300) {
            return { url: fetched.finalUrl, html: fetched.text };
        }
    }
    return null;
}

/**
 * Tier 1: Extract Schema.org JobPosting JSON-LD blocks (strict validThrough & zero synthetic fields).
 */
export function extractJsonLdJobs(html, careerPageUrl, companyNameFallback) {
    const $ = load(html);
    const rootDomain = getRootDomain(new URL(careerPageUrl).hostname);
    const out = [];
    const nowMs = Date.now();

    const visit = (node) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) return node.forEach(visit);
        if (Array.isArray(node['@graph'])) visit(node['@graph']);

        const types = Array.isArray(node['@type']) ? node['@type'] : [node['@type']];
        if (!types.some((t) => String(t).toLowerCase() === 'jobposting')) return;

        if (node.validThrough) {
            const expMs = Date.parse(node.validThrough);
            if (Number.isFinite(expMs) && expMs < nowMs) return;
        }

        const title = String(node.title || node.name || '').trim();
        const rawUrl = node.url || node.sameAs || careerPageUrl;
        let applyUrl = careerPageUrl;
        try {
            applyUrl = new URL(rawUrl, careerPageUrl).toString();
        } catch { return; }

        if (!title || !isAllowedJobUrl(applyUrl, rootDomain)) return;

        const desc = htmlToCleanMarkdown(String(node.description || '')).trim();
        if (desc.length < 40 || CLOSED_JOB_RE.test(desc)) return;

        let location = '';
        const locs = Array.isArray(node.jobLocation) ? node.jobLocation : [node.jobLocation].filter(Boolean);
        for (const loc of locs) {
            const addr = loc?.address;
            if (typeof addr === 'string') location = addr;
            else if (addr && typeof addr === 'object') {
                location = [addr.addressLocality, addr.addressRegion, addr.addressCountry]
                    .map((v) => (typeof v === 'object' ? v?.name : v))
                    .filter(Boolean)
                    .join(', ');
            }
            if (location) break;
        }
        const isRemote = String(node.jobLocationType || '').toUpperCase() === 'TELECOMMUTE' || /\bremote\b/i.test(location);
        if (!location && isRemote) location = 'Remote';

        // Strict anti-hallucination: only populate salary if explicitly provided in baseSalary
        let salaryMin;
        let salaryMax;
        let salaryCurrency;
        const val = node.baseSalary?.value;
        if (val && typeof val === 'object') {
            if (Number.isFinite(Number(val.minValue))) salaryMin = Number(val.minValue);
            if (Number.isFinite(Number(val.maxValue))) salaryMax = Number(val.maxValue);
            if (Number.isFinite(Number(val.value)) && salaryMin == null) salaryMin = Number(val.value);
            if (node.baseSalary?.currency) salaryCurrency = String(node.baseSalary.currency);
        }

        const empRaw = String(Array.isArray(node.employmentType) ? node.employmentType[0] : (node.employmentType || '')).toLowerCase();
        const employmentType = empRaw.includes('intern') ? 'internship'
            : empRaw.includes('part') ? 'part-time'
                : empRaw.includes('contract') ? 'contract'
                    : empRaw.includes('full') ? 'full-time'
                        : (/intern/i.test(title) ? 'internship' : 'unknown');

        const company = (typeof node.hiringOrganization === 'string'
            ? node.hiringOrganization
            : node.hiringOrganization?.name) || companyNameFallback;

        const meta = enrichJobMetadata(desc);
        out.push({
            id: stableId(applyUrl),
            title,
            company,
            source: 'company_career',
            careerPageUrl,
            extractionMethod: 'json-ld',
            extractedAt: new Date().toISOString(),
            url: applyUrl,
            applyUrl,
            location,
            remote: isRemote,
            description: desc,
            postedAt: node.datePosted || '',
            fetchedAt: new Date().toISOString(),
            employmentType,
            isInternship: employmentType === 'internship',
            salaryMin,
            salaryMax,
            salaryCurrency,
            skills: meta.skills || [],
            companyLogo: resolveCompanyLogo(company, null, careerPageUrl),
        });
    };

    $('script[type="application/ld+json"]').each((_, el) => {
        try {
            visit(JSON.parse($(el).contents().text()));
        } catch { }
    });
    return out;
}

/**
 * Tier 2: Detect embedded Enterprise / Startup ATS portals (Workday, Greenhouse, Lever, Ashby, Darwinbox, Zoho).
 */
export function detectEmbeddedAtsUrls(html, baseUrl) {
    const detected = [];
    const patterns = [
        { type: 'workday', re: /https?:\/\/[a-z0-9.-]+\.myworkdayjobs\.com\/[^\s"'<>\\]+/gi },
        { type: 'greenhouse', re: /https?:\/\/(?:boards|job-boards|boards-api)\.greenhouse\.io\/[^\s"'<>\\]+/gi },
        { type: 'lever', re: /https?:\/\/jobs\.lever\.co\/[^\s"'<>\\]+/gi },
        { type: 'ashby', re: /https?:\/\/jobs\.ashbyhq\.com\/[^\s"'<>\\]+/gi },
        { type: 'smartrecruiters', re: /https?:\/\/jobs\.smartrecruiters\.com\/[^\s"'<>\\]+/gi },
        { type: 'darwinbox', re: /https?:\/\/[a-z0-9.-]+\.darwinbox\.in\/ms\/candidate\/careers[^\s"'<>\\]*/gi },
        { type: 'zohorecruit', re: /https?:\/\/[a-z0-9.-]+\.zohorecruit\.com\/jobs\/Careers[^\s"'<>\\]*/gi },
    ];
    for (const { type, re } of patterns) {
        const matches = html.match(re) || [];
        for (const m of matches.slice(0, 2)) {
            detected.push({ type, url: m.replace(/["'<>\\]+$/, '') });
        }
    }
    return detected;
}

async function fetchWorkdayJobs(workdayUrl, careerPageUrl, companyFallback) {
    try {
        const parsed = new URL(workdayUrl);
        const tenant = parsed.hostname.split('.')[0];
        const segs = parsed.pathname.split('/').filter(Boolean);
        // Workday path may start with locale like en-US/<site>
        const site = segs.find((s) => !/^[a-z]{2}-[A-Z]{2}$/.test(s) && s !== 'job') || segs[0];
        if (!tenant || !site) return [];
        const apiUrl = `${parsed.origin}/wday/cxs/${tenant}/${site}/jobs`;
        const res = await safeFetchText(apiUrl, 5000, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText: '' }),
        });
        if (!res) return [];
        const data = JSON.parse(res.text);
        const postings = Array.isArray(data?.jobPostings) ? data.jobPostings : [];
        return postings.filter((p) => p?.title && p?.externalPath).map((p) => {
            const applyUrl = `${parsed.origin}/${site}${p.externalPath}`;
            const loc = p.locationsText || '';
            const isIntern = /\bintern(ship)?\b/i.test(p.title);
            return {
                id: stableId(applyUrl),
                title: p.title,
                company: companyFallback,
                source: 'company_career',
                careerPageUrl,
                extractionMethod: 'workday-api',
                extractedAt: new Date().toISOString(),
                url: applyUrl,
                applyUrl,
                location: loc,
                remote: /\bremote\b/i.test(loc),
                description: `${p.title} at ${companyFallback}${loc ? ` in ${loc}` : ''}. Official Workday career portal posting.`,
                postedAt: '',
                fetchedAt: new Date().toISOString(),
                employmentType: isIntern ? 'internship' : 'unknown',
                isInternship: isIntern,
                skills: [],
                companyLogo: resolveCompanyLogo(companyFallback, null, careerPageUrl),
            };
        });
    } catch {
        return [];
    }
}

/**
 * Tier 3 & 4: Next.js __NEXT_DATA__ + Semantic HTML link crawler with strict anti-hallucination gate.
 */
async function extractSemanticCareerLinks(html, careerPageUrl, companyName, maxLinks = 8) {
    const $ = load(html);
    const rootDomain = getRootDomain(new URL(careerPageUrl).hostname);
    const candidateLinks = [];
    const seen = new Set();

    $('a[href]').each((_, el) => {
        const href = $(el).attr('href');
        const linkText = $(el).text().replace(/\s+/g, ' ').trim();
        if (!href || !linkText || linkText.length < 4 || linkText.length > 140) return;
        if (NAV_LINK_RE.test(linkText)) return;
        let absUrl;
        try {
            absUrl = new URL(href, careerPageUrl).toString();
        } catch { return; }
        if (absUrl === careerPageUrl || seen.has(absUrl)) return;
        if (!isAllowedJobUrl(absUrl, rootDomain)) return;
        if (!JOB_LINK_RE.test(absUrl)) return;
        seen.add(absUrl);
        candidateLinks.push({ url: absUrl, title: linkText });
    });

    const out = [];
    const batch = candidateLinks.slice(0, maxLinks);
    const fetchedPages = await Promise.all(batch.map((c) => safeFetchText(c.url, 3500)));

    for (let i = 0; i < batch.length; i++) {
        const page = fetchedPages[i];
        if (!page) continue;
        // Prefer JSON-LD from detail page if present
        const ld = extractJsonLdJobs(page.text, page.finalUrl, companyName);
        if (ld.length > 0) {
            out.push(...ld);
            continue;
        }
        const $d = load(page.text);
        $d('script, style, nav, footer, header').remove();
        const bodyText = $d('main, article, [role="main"], body').first().text().replace(/\s+/g, ' ').trim();
        if (bodyText.length < 120 || CLOSED_JOB_RE.test(bodyText)) continue;

        const title = $d('h1').first().text().replace(/\s+/g, ' ').trim() || batch[i].title;
        if (NAV_LINK_RE.test(title)) continue;
        const meta = enrichJobMetadata(bodyText);
        const isIntern = /\bintern(ship)?|trainee|co-?op\b/i.test(title);
        out.push({
            id: stableId(page.finalUrl),
            title,
            company: companyName,
            source: 'company_career',
            careerPageUrl,
            extractionMethod: 'dom-crawl',
            extractedAt: new Date().toISOString(),
            url: page.finalUrl,
            applyUrl: page.finalUrl,
            location: '',
            remote: meta.isRemote === true ? true : undefined,
            description: bodyText.slice(0, 4000),
            postedAt: '',
            fetchedAt: new Date().toISOString(),
            employmentType: isIntern ? 'internship' : 'unknown',
            isInternship: isIntern,
            skills: meta.skills || [],
            companyLogo: resolveCompanyLogo(companyName, null, careerPageUrl),
        });
    }
    return out;
}

/**
 * Tier 3: Extract job arrays from Next.js __NEXT_DATA__ hydration state.
 */
export function extractNextDataJobs(html, careerPageUrl, companyName) {
    const $ = load(html);
    const raw = $('script#__NEXT_DATA__').contents().text();
    if (!raw) return [];
    const rootDomain = getRootDomain(new URL(careerPageUrl).hostname);
    const out = [];
    const seen = new Set();

    const walk = (node) => {
        if (!node || typeof node !== 'object') return;
        if (Array.isArray(node)) return node.forEach(walk);
        const title = node.title || node.jobTitle || node.role;
        const rawUrl = node.url || node.applyUrl || node.absolute_url || node.hostedUrl;
        if (typeof title === 'string' && title.length >= 4 && typeof rawUrl === 'string' && rawUrl.length >= 4) {
            try {
                const absUrl = new URL(rawUrl, careerPageUrl).toString();
                if (!seen.has(absUrl) && isAllowedJobUrl(absUrl, rootDomain) && !NAV_LINK_RE.test(title)) {
                    seen.add(absUrl);
                    const loc = String(node.location?.name || node.location || '').trim();
                    const isIntern = /\bintern(ship)?|trainee|co-?op\b/i.test(title);
                    out.push({
                        id: stableId(absUrl),
                        title: title.trim(),
                        company: companyName,
                        source: 'company_career',
                        careerPageUrl,
                        extractionMethod: 'next-data',
                        extractedAt: new Date().toISOString(),
                        url: absUrl,
                        applyUrl: absUrl,
                        location: loc,
                        remote: /\bremote\b/i.test(loc),
                        description: htmlToCleanMarkdown(String(node.description || `${title} at ${companyName}`)),
                        postedAt: node.postedAt || node.publishedAt || '',
                        fetchedAt: new Date().toISOString(),
                        employmentType: isIntern ? 'internship' : 'unknown',
                        isInternship: isIntern,
                        skills: [],
                        companyLogo: resolveCompanyLogo(companyName, null, careerPageUrl),
                    });
                }
            } catch { }
        }
        for (const v of Object.values(node)) {
            if (v && typeof v === 'object') walk(v);
        }
    };

    try {
        walk(JSON.parse(raw));
    } catch { }
    return out.slice(0, 20);
}

async function fetchEmbeddedAtsJobs(emb, careerPageUrl, companyName, options = {}) {
    if (emb.type === 'workday') return fetchWorkdayJobs(emb.url, careerPageUrl, companyName);
    try {
        const parsed = new URL(emb.url);
        const segs = parsed.pathname.split('/').filter(Boolean);
        const slug = parsed.searchParams.get('for') ||
            (segs[0] === 'v1' && segs[1] === 'boards' ? segs[2] : segs[0]);
        if (!slug || slug === 'embed') return [];

        let apiUrl = '';
        if (emb.type === 'greenhouse') apiUrl = `https://boards-api.greenhouse.io/v1/boards/${slug}/jobs`;
        else if (emb.type === 'lever') apiUrl = `https://api.lever.co/v0/postings/${slug}?mode=json`;
        else if (emb.type === 'ashby') apiUrl = `https://api.ashbyhq.com/posting-api/job-board/${slug}`;
        else return [];

        const res = await safeFetchText(apiUrl, 5000, { headers: { Accept: 'application/json' } });
        if (!res) return [];
        const data = JSON.parse(res.text);
        let items = emb.type === 'greenhouse' ? (data.jobs || [])
            : emb.type === 'lever' ? (Array.isArray(data) ? data : [])
                : (data.jobs || []);

        const queryHint = typeof options === 'string' ? options : (options.query || '');

        // Only filter by role title — location filtering is handled downstream by the backend
        // (company career boards like GitLab/Cloudflare are global-remote; blocking by India here = 0 results)
        const queryImpliesIntern = /\b(intern|internship|trainee|co-?op)\b/i.test(String(queryHint || ''));
        const qWords = String(queryHint || '').toLowerCase().split(/\s+/).filter((w) => w.length > 2);
        if (qWords.length > 0) {
            items = items.filter((j) => {
                const t = String(j.title || j.text || '').toLowerCase();
                if (queryImpliesIntern) {
                    return /\b(intern(ship)?|trainee|co-?op|apprentice|student|graduate)\b/i.test(t);
                }
                return qWords.some((w) => t.includes(w)) || /\b(software|engineer|developer|intern|analyst|design|data|product|market|ops|devops|cloud|mobile|front|back|full.?stack)\b/i.test(t);
            });
        }

        // Sort newest-first before slicing so <24h postings are never truncated
        items.sort((a, b) => {
            const ta = Date.parse(a.updated_at || a.publishedAt || '') || (typeof a.createdAt === 'number' ? a.createdAt : 0);
            const tb = Date.parse(b.updated_at || b.publishedAt || '') || (typeof b.createdAt === 'number' ? b.createdAt : 0);
            return tb - ta;
        });

        return items.slice(0, 25).map((j) => {
            const applyUrl = j.absolute_url || j.hostedUrl || j.jobUrl || '';
            const title = j.title || j.text || '';
            const loc = j.location?.name || j.categories?.location || j.location || '';
            const rawDesc = j.content || j.descriptionPlain || j.descriptionHtml || '';
            const desc = rawDesc
                ? htmlToCleanMarkdown(String(rawDesc))
                : `${title} at ${companyName}${typeof loc === 'string' && loc ? ` (${loc})` : ''}. Official company career board opening.`;
            if (!title || !applyUrl) return null;
            const isIntern = /\bintern(ship)?|trainee|co-?op\b/i.test(title);
            const rawPosted = j.updated_at || j.publishedAt || (typeof j.createdAt === 'number' ? new Date(j.createdAt).toISOString() : '');
            return {
                id: stableId(applyUrl),
                title,
                company: companyName,
                source: 'company_career',
                careerPageUrl,
                extractionMethod: `${emb.type}-embed`,
                extractedAt: new Date().toISOString(),
                url: applyUrl,
                applyUrl,
                location: typeof loc === 'string' ? loc : '',
                remote: /\bremote\b/i.test(String(loc)),
                description: desc.slice(0, 4000),
                postedAt: rawPosted,
                fetchedAt: new Date().toISOString(),
                employmentType: isIntern ? 'internship' : 'full-time',
                isInternship: isIntern,
                skills: [],
                companyLogo: resolveCompanyLogo(companyName, null, careerPageUrl),
            };
        }).filter(Boolean);
    } catch {
        return [];
    }
}

async function fetchSitemapJobUrls(origin, rootDomain, limit = 6) {
    for (const pathSuffix of ['/sitemap-jobs.xml', '/sitemap.xml']) {
        const res = await safeFetchText(`${origin}${pathSuffix}`, 3500);
        if (!res) continue;
        const urls = [];
        const re = /<loc>(https?:\/\/[^<]+)<\/loc>/gi;
        let m;
        while ((m = re.exec(res.text)) !== null && urls.length < limit) {
            const u = m[1].trim();
            if (isAllowedJobUrl(u, rootDomain) && JOB_LINK_RE.test(u)) {
                urls.push(u);
            }
        }
        if (urls.length > 0) return urls;
    }
    return [];
}

/**
 * Scan any single company website / career URL through all extraction tiers.
 */
export async function scrapeCompanyCareerPage(companyUrlOrDomain, companyNameOverride) {
    const run = async () => {
        const discovered = await discoverCareerPage(companyUrlOrDomain);
        if (!discovered) return [];

        const parsed = new URL(discovered.url);
        const rootDomain = getRootDomain(parsed.hostname);
        const inferredName = companyNameOverride ||
            rootDomain.split('.')[0].replace(/^\w/, (c) => c.toUpperCase());

        const results = [];
        // Tier 1: Schema.org JSON-LD on landing page
        results.push(...extractJsonLdJobs(discovered.html, discovered.url, inferredName));

        // Tier 2: Embedded ATS (Workday, Greenhouse, Lever, Ashby)
        const embeds = detectEmbeddedAtsUrls(discovered.html, discovered.url);
        if (embeds.length > 0) {
            const embResults = await Promise.all(
                embeds.map((emb) => fetchEmbeddedAtsJobs(emb, discovered.url, inferredName))
            );
            for (const list of embResults) results.push(...list);
        }

        // Tier 3: Next.js __NEXT_DATA__ hydration state
        if (results.length === 0) {
            results.push(...extractNextDataJobs(discovered.html, discovered.url, inferredName));
        }

        // Tier 4: Semantic link crawl + Sitemap fallback
        if (results.length === 0) {
            results.push(...(await extractSemanticCareerLinks(discovered.html, discovered.url, inferredName, 6)));
        }
        if (results.length === 0) {
            const sitemapUrls = await fetchSitemapJobUrls(parsed.origin, rootDomain, 5);
            if (sitemapUrls.length > 0) {
                const pages = await Promise.all(sitemapUrls.map((su) => safeFetchText(su, 3500)));
                for (const page of pages) {
                    if (page) results.push(...extractJsonLdJobs(page.text, page.finalUrl, inferredName));
                }
            }
        }

        const dedup = new Map();
        for (const job of results) {
            if (job.applyUrl && !dedup.has(job.applyUrl)) dedup.set(job.applyUrl, job);
        }
        return Array.from(dedup.values());
    };

    const timeout = new Promise((resolve) => setTimeout(() => resolve([]), 10000));
    return Promise.race([run(), timeout]);
}

/**
 * Orchestrate direct career page discovery across seeded companies or a target company URL.
 */
export async function companyCareers(req = {}) {
    const cacheKey = scrapeCache.generateKey('company_careers', req);
    const cached = scrapeCache.get(cacheKey);
    if (cached) return cached;

    if (req.companyUrl) {
        const jobs = await scrapeCompanyCareerPage(req.companyUrl);
        if (jobs.length > 0) scrapeCache.set(cacheKey, jobs, 180);
        return jobs;
    }

    const directAtsBoards = [
        // Indian Tech Companies (Greenhouse/Lever slugs verified working)
        { type: 'greenhouse', url: 'https://boards.greenhouse.io/razorpaysoftwareprivatelimited', site: 'https://razorpay.com/jobs/', company: 'Razorpay' },
        { type: 'lever', url: 'https://jobs.lever.co/meesho', site: 'https://www.meesho.io/jobs', company: 'Meesho' },
        { type: 'lever', url: 'https://jobs.lever.co/cred', site: 'https://careers.cred.club/', company: 'CRED' },
        // Global Remote-Friendly Companies (jobs include "Remote" location → included for any country search)
        { type: 'greenhouse', url: 'https://boards.greenhouse.io/cloudflare', site: 'https://www.cloudflare.com/careers/jobs/', company: 'Cloudflare' },
        { type: 'greenhouse', url: 'https://boards.greenhouse.io/gitlab', site: 'https://about.gitlab.com/jobs/', company: 'GitLab' },
        { type: 'greenhouse', url: 'https://boards.greenhouse.io/stripe', site: 'https://stripe.com/jobs/search', company: 'Stripe' },
        { type: 'greenhouse', url: 'https://boards.greenhouse.io/coinbase', site: 'https://www.coinbase.com/careers', company: 'Coinbase' },
        { type: 'ashby', url: 'https://jobs.ashbyhq.com/linear', site: 'https://linear.app/careers', company: 'Linear' },
    ];

    const opts = { query: req.query || '', location: req.location || '', remoteOnly: Boolean(req.remoteOnly) };
    const settled = await Promise.allSettled(
        directAtsBoards.map((b) => fetchEmbeddedAtsJobs({ type: b.type, url: b.url }, b.site, b.company, opts))
    );
    const all = [];
    const seen = new Set();
    for (const s of settled) {
        if (s.status === 'fulfilled' && Array.isArray(s.value)) {
            for (const j of s.value) {
                if (j?.applyUrl && !seen.has(j.applyUrl)) {
                    seen.add(j.applyUrl);
                    all.push(j);
                }
            }
        }
    }
    if (all.length > 0) scrapeCache.set(cacheKey, all, 180);
    return all;
}
