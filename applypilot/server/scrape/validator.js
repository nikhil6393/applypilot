import { isJobLocationMatch as geoResolverLocationMatch } from './geo-resolver.js';
import { detectDomainFromQuery, matchesDomainJob, isSoftwareEngineerInternQuery, isSoftwareEngineerFullTimeQuery, matchesSoftwareEngineerInternRole, matchesSoftwareEngineerFullTimeRole, } from './RoleExpansionConfig.js';
import { semanticMatchJob } from '../../shared/roleTaxonomy.js';
import { extractEligibleBatches, formatEligibleBatchText, extractIndianCitizenEligibility, extractVisaSponsorship } from './metadata-extractor.js';
import { assertSafeUrl } from '../security/ssrf.js';
const VALID_SOURCES = new Set([
    'company_career',
    'linkedin',
    'naukri',
    'naukari',
    'greenhouse',
    'lever',
    'ashby',
    'freehire',
    'remotive',
    'himalayas',
    'remoteok',
    'arbeitnow',
    'weworkremotely',
    'yc',
    'jobicy',
    'internshala',
    'unstop',
    'simplify_jobs',
    'smartrecruiters',
    'glassdoor',
    'workable',
    'workingnomads',
    'linkedin_dork',
    'manual',
]);
const DUMMY_SLUG_PATTERNS = [
    /job-listings-software-engineer-intern-zomato/i,
    /job-listings-full-stack-developer-swiggy/i,
    /job-listings-backend-engineer-razorpay/i,
    /job-listings-sde-intern-phonepe/i,
    /job-listings-frontend-engineer-cred/i,
    /job-listings-[a-z-]+(?<!-\d{4,})$/i, // Catch dummy slugs without numeric/alphanumeric job IDs
];
const PLACEHOLDER_TEXTS = [
    'see listing',
    'see naukri',
    'tech company',
    'top tech hiring partner',
    'n/a',
    'unknown',
    'sample company',
];
/**
 * Strips tracking parameters, affiliate tokens, and session garbage to get the clean canonical URL.
 */
export function cleanCanonicalUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string')
        return '';
    try {
        const parsed = new URL(rawUrl);
        const trackers = [
            'utm_source',
            'utm_medium',
            'utm_campaign',
            'utm_term',
            'utm_content',
            'ref',
            'refId',
            'trackingId',
            'fbclid',
            'gclid',
            'src',
            'source',
            'gh_src',
            'lever-source',
        ];
        for (const key of trackers) {
            parsed.searchParams.delete(key);
        }
        let clean = parsed.toString();
        if (clean.endsWith('?'))
            clean = clean.slice(0, -1);
        return clean;
    }
    catch {
        return rawUrl.trim();
    }
}
/**
 * Validates a job posting against strict data integrity rules:
 * 1. URL must resolve to a specific, real posting (not a homepage or dummy template slug).
 * 2. Title and company must be non-empty and cannot be generic placeholders.
 * 3. postedAt must be a valid ISO string parsed from source; cannot default to "now" arbitrarily.
 * 4. applicantCount: only preserved if explicitly parsed as a finite non-negative number.
 */
export function validateJobPosting(raw) {
    if (!raw || typeof raw !== 'object') {
        return { valid: false, reason: 'Empty or non-object job payload' };
    }
    // 1. Validate URL & ApplyURL
    const targetUrl = (raw.applyUrl || raw.url || '').trim();
    if (!targetUrl || targetUrl === '#' || !/^https?:\/\//i.test(targetUrl)) {
        return { valid: false, reason: `Invalid or missing URL: ${targetUrl}` };
    }
    // Reject dummy template slugs
    for (const pattern of DUMMY_SLUG_PATTERNS) {
        if (pattern.test(targetUrl)) {
            return { valid: false, reason: `Rejected dummy/placeholder URL pattern: ${targetUrl}` };
        }
    }
    // 2. Validate Title
    const title = (raw.title || '').trim();
    if (!title || title.length < 3) {
        return { valid: false, reason: `Invalid or missing title: "${title}"` };
    }
    if (PLACEHOLDER_TEXTS.includes(title.toLowerCase())) {
        return { valid: false, reason: `Title is a placeholder: "${title}"` };
    }
    // 3. Validate Company
    const company = (raw.company || '').trim();
    if (!company || company.length < 2) {
        return { valid: false, reason: `Invalid or missing company: "${company}"` };
    }
    if (PLACEHOLDER_TEXTS.includes(company.toLowerCase())) {
        return { valid: false, reason: `Company is a placeholder: "${company}"` };
    }
    // 4. Validate Source
    const source = (raw.source || '').toLowerCase();
    if (!VALID_SOURCES.has(source)) {
        return { valid: false, reason: `Unrecognized source platform: "${raw.source}"` };
    }
    // 5. Validate and sanitize postedAt
    let validPostedAt = raw.postedAt || raw.postedDate || '';
    if (validPostedAt) {
        const parsedTime = Date.parse(validPostedAt);
        if (!Number.isFinite(parsedTime)) {
            validPostedAt = '';
        }
    }
    // 6. Validate applicantCount (must be genuine number, never fabricated)
    let validApplicantCount = undefined;
    if (typeof raw.applicantCount === 'number' &&
        Number.isFinite(raw.applicantCount) &&
        raw.applicantCount >= 0) {
        validApplicantCount = Math.floor(raw.applicantCount);
    }
    // 7. Validate employmentType
    let employmentType = 'unknown';
    if (raw.employmentType &&
        ['full-time', 'part-time', 'contract', 'internship', 'unknown'].includes(raw.employmentType)) {
        employmentType = raw.employmentType;
    }
    else if (raw.isInternship || /intern|co-?op|trainee/i.test(title)) {
        employmentType = 'internship';
    }
    const isIntern = employmentType === 'internship' ||
        Boolean(raw.isInternship) ||
        /intern|co-?op|trainee/i.test(title);
    const canonicalUrl = cleanCanonicalUrl(targetUrl);
    const descText = (raw.description || title).trim();
    const batches = (Array.isArray(raw.eligibleBatches) && raw.eligibleBatches.length > 0)
        ? raw.eligibleBatches
        : extractEligibleBatches(descText, title);
    const batchText = raw.eligibleBatchText && raw.eligibleBatchText !== 'All Batches Eligible'
        ? raw.eligibleBatchText
        : batches?.length
            ? formatEligibleBatchText(batches, isIntern, title, descText)
            : '';
    const cleanLocation = (raw.location || '').trim();
    const primaryWorkplaceText = `${raw.workplace || ''} ${cleanLocation} ${title} ${(Array.isArray(raw.tags) ? raw.tags : []).join(' ')}`;
    const hasExplicitNoRemote = /\b(not\s*(?:eligible\s*for|open\s*to)?\s*remote|no\s*remote|not\s*a\s*remote\s*(?:role|position|job)|remote\s*(?:work\s*)?is\s*not\s*(?:permitted|allowed|available|offered|eligible|supported)|on[- ]?site\s*only|in[- ]?person\s*only|must\s*be\s*(?:on[- ]?site|in[- ]?person|in[- ]?office|located\s*in\s*our))\b/i.test(`${primaryWorkplaceText} ${descText}`);
    const isHybrid = !hasExplicitNoRemote && Boolean(
        raw.workplace === 'Hybrid' ||
        raw.isHybrid === true ||
        /\bhybrid\b/i.test(primaryWorkplaceText) ||
        /\b(hybrid\s*(?:model|role|schedule|work)|in[- ]office\s*\d+\s*days)\b/i.test(descText)
    );
    const isRemote = !hasExplicitNoRemote && !isHybrid && Boolean(
        raw.workplace === 'Remote' ||
        ((raw.remote === true || raw.isRemote === true) && !hasExplicitNoRemote) ||
        /\b(remote|wfh|work\s*from\s*home|anywhere|worldwide|virtual)\b/i.test(primaryWorkplaceText) ||
        /\b(100%\s*remote|fully\s*remote|strictly\s*remote|remote\s*first|work\s*from\s*anywhere)\b/i.test(descText)
    );
    const hasWorkplaceEvidence = Boolean(
        raw.workplace ||
        raw.remote !== undefined ||
        raw.isRemote !== undefined ||
        raw.isHybrid !== undefined ||
        /\b(remote|wfh|work\s*from\s*home|hybrid|on[- ]?site|in[- ]office)\b/i.test(`${primaryWorkplaceText} ${descText}`)
    );
    const workplace = isHybrid ? 'Hybrid' : (isRemote ? 'Remote' : (cleanLocation ? 'Onsite' : (raw.workplace || 'Unverified')));
    const remote = isRemote ? true : (raw.remote !== undefined ? Boolean(raw.remote) : (hasWorkplaceEvidence && cleanLocation ? false : undefined));
    const sponsorsVisa = raw.sponsorsVisa !== undefined ? raw.sponsorsVisa : extractVisaSponsorship(`${title} ${descText}`);
    const indianCitizenEligibility = raw.indianCitizenEligibility || extractIndianCitizenEligibility({
        text: descText,
        title,
        location: cleanLocation,
        sponsorsVisa,
        remote,
    });
    const cleanJob = {
        id: raw.id || `${source}_${Math.random().toString(36).slice(2, 10)}`,
        title,
        company,
        source,
        url: canonicalUrl,
        applyUrl: canonicalUrl,
        canonicalUrl,
        location: cleanLocation,
        workplace,
        workMode: workplace,
        isHybrid,
        isRemote,
        remote,
        description: descText,
        descriptionHtml: raw.descriptionHtml,
        postedAt: validPostedAt || '',
        postedDate: validPostedAt || undefined,
        postedRelative: raw.postedRelative,
        postedDateKind: raw.postedDateKind || (source === 'greenhouse' || source === 'ashby' || source === 'lever'
            ? 'updated'
            : raw.postedRelative
                ? 'approximate'
                : validPostedAt && !validPostedAt.includes('T00:00:00')
                    ? 'exact'
                    : 'unknown'),
        rawPostingTime: raw.rawPostingTime || raw.postedRelative,
        verificationStatus: raw.verificationStatus || (source === 'greenhouse' || source === 'ashby' || source === 'lever'
            ? 'verified_active'
            : 'unverified'),
        verifiedAt: raw.verifiedAt,
        duplicateOf: raw.duplicateOf,
        duplicateCount: raw.duplicateCount,
        applicantCount: validApplicantCount,
        isInternship: isIntern,
        eligibleBatches: batches,
        eligibleBatchText: batchText,
        tags: Array.isArray(raw.tags) ? raw.tags : [],
        fetchedAt: raw.fetchedAt || new Date().toISOString(),
        employmentType,
        skills: Array.isArray(raw.skills) ? raw.skills : [],
        salary: raw.salary,
        salaryRange: raw.salaryRange,
        seniority: raw.seniority,
        techStack: Array.isArray(raw.techStack) ? raw.techStack : undefined,
        sponsorsVisa,
        indianCitizenEligibility,
        companyLogo: raw.companyLogo,
    };
    return { valid: true, job: cleanJob };
}
/**
 * Validates advanced filter fields in a ScrapeRequest body.
 */
export function validateScrapeRequest(raw) {
    if (!raw || typeof raw !== 'object') {
        return { valid: true };
    }
    if (raw.requiredSkills !== undefined && !Array.isArray(raw.requiredSkills)) {
        return { valid: false, reason: 'requiredSkills must be an array' };
    }
    if (raw.preferredSkills !== undefined && !Array.isArray(raw.preferredSkills)) {
        return { valid: false, reason: 'preferredSkills must be an array' };
    }
    if (raw.excludeKeywords !== undefined && !Array.isArray(raw.excludeKeywords)) {
        return { valid: false, reason: 'excludeKeywords must be an array' };
    }
    if (raw.seniorityLevels !== undefined && !Array.isArray(raw.seniorityLevels)) {
        return { valid: false, reason: 'seniorityLevels must be an array' };
    }
    const validSeniority = ['entry', 'mid', 'senior', 'principal'];
    if (raw.seniorityLevels?.some((s) => !validSeniority.includes(s))) {
        return { valid: false, reason: 'seniorityLevels contains invalid value' };
    }
    if (raw.salaryMin !== undefined && (typeof raw.salaryMin !== 'number' || raw.salaryMin < 0)) {
        return { valid: false, reason: 'salaryMin must be a non-negative number' };
    }
    if (raw.salaryMax !== undefined && (typeof raw.salaryMax !== 'number' || raw.salaryMax < 0)) {
        return { valid: false, reason: 'salaryMax must be a non-negative number' };
    }
    if (raw.minExperienceYears !== undefined && (typeof raw.minExperienceYears !== 'number' || raw.minExperienceYears < 0)) {
        return { valid: false, reason: 'minExperienceYears must be a non-negative number' };
    }
    if (raw.maxExperienceYears !== undefined && (typeof raw.maxExperienceYears !== 'number' || raw.maxExperienceYears < 0)) {
        return { valid: false, reason: 'maxExperienceYears must be a non-negative number' };
    }
    if (raw.benefits !== undefined && !Array.isArray(raw.benefits)) {
        return { valid: false, reason: 'benefits must be an array' };
    }
    if (raw.companySizes !== undefined && !Array.isArray(raw.companySizes)) {
        return { valid: false, reason: 'companySizes must be an array' };
    }
    if (raw.industries !== undefined && !Array.isArray(raw.industries)) {
        return { valid: false, reason: 'industries must be an array' };
    }
    return { valid: true };
}
/**
 * Filter an array of candidate job objects through the integrity validator.
 * Rejects invalid, template-generated, or missing-field records.
 */
export function validateAndFilterJobs(rawList) {
    const verified = [];
    for (const raw of rawList) {
        const res = validateJobPosting(raw);
        if (res.valid && res.job) {
            verified.push(res.job);
        }
        else if (res.reason) {
            // Diagnostic audit logging
            // console.debug(`[validator] Dropped job: ${res.reason}`);
        }
    }
    return verified;
}
export function isJobWorkplaceMatch(job, workplaceType) {
    if (!workplaceType || workplaceType === 'all' || workplaceType === 'any')
        return true;
    const text = `${job.location || ''} ${job.title || ''} ${(job.tags || []).join(' ')}`.toLowerCase();
    const isRemote = job.remote === true || /\bremote\b|\bwork from home\b|\bwfh\b|\banywhere\b|\bworldwide\b/i.test(text);
    const isHybrid = /\bhybrid\b/i.test(text);
    if (workplaceType === 'remote')
        return isRemote;
    if (workplaceType === 'hybrid')
        return isHybrid;
    if (workplaceType === 'onsite')
        return !isRemote && !isHybrid;
    return true;
}
export function isJobLocationMatch(jobLocation, isJobRemoteOrRequestedLocation = false, requestedLocation, remoteOnly) {
    return geoResolverLocationMatch(jobLocation, isJobRemoteOrRequestedLocation, requestedLocation, remoteOnly);
}
export function isJobTypeMatch(jobOrTitle, jobType, internshipsOnly) {
    const job = typeof jobOrTitle === 'string' ? { title: jobOrTitle } : jobOrTitle;
    const isInternshipReq = internshipsOnly || jobType === 'internship';
    const titleLower = (job.title || '').toLowerCase();
    const text = `${titleLower} ${(job.tags || []).join(' ')} ${job.description || ''}`.toLowerCase();
    
    // Explicit internship tokens in title, metadata, or tags
    const titleHasIntern = /\b(intern(ship)?|co-?op|working\s+student|werkstudent|praktikant|trainee|apprentice|apprenticeship|fellow(ship)?|student\s+intern|sde\s+intern|swe\s+intern|campus(\s+hiring)?|graduate\s+engineer)\b/i.test(titleLower);
    const isInternMeta = job.isInternship === true || job.employmentType === 'internship' || job.roleType === 'Internship';
    const tagHasIntern = (job.tags || []).some((t) => /\b(intern(ship)?|co-?op|trainee|apprentice)\b/i.test(String(t)));

    // Strict non-intern/senior exclusion
    const isSeniorOnly = /\b(senior|sr\.|lead|principal|staff|director|vp|head\s+of|manager|chief|architect)\b/i.test(titleLower) &&
        !/\bintern\b/i.test(titleLower);

    if (isInternshipReq) {
        if (isSeniorOnly)
            return false;
        // Strictly require internship indicator on the title, explicit flag, or tags
        if (titleHasIntern || isInternMeta || tagHasIntern)
            return true;
        return false;
    }
    if (jobType === 'fulltime') {
        if (titleHasIntern || isInternMeta || tagHasIntern)
            return false;
        if (job.employmentType && job.employmentType !== 'unknown' && job.employmentType !== 'full-time')
            return false;
        if (/\b(contract|freelance|temporary|part[- ]time|consultant)\b/i.test(text))
            return false;
        return true;
    }
    if (jobType === 'contract') {
        const isContract = job.type === 'contract' ||
            job.employmentType === 'contract' ||
            /\b(contract|freelance|temporary|c2c)\b/i.test(text);
        return isContract;
    }
    return true;
}
const NON_TECH_EXCLUDE = /\b(barista|line cook|cook|chef|dishwasher|server|waiter|waitress|bartender|cashier|janitor|cleaner|custodian|driver|courier|nurse|dentist|dental|doctor|pharmacist|receptionist|store associate|retail|clerk|attendant|sales representative|account executive|talent acquisition|social media manager|legal counsel|lawyer|paralegal|physician|therapist|security guard)\b/i;

const TECH_TITLE_KEYWORDS = [
    'software', 'developer', 'engineer', 'engineering', 'frontend', 'front-end',
    'backend', 'back-end', 'fullstack', 'full-stack', 'web', 'python', 'java',
    'javascript', 'typescript', 'react', 'node', 'node.js', 'ai', 'ml',
    'machine learning', 'data', 'cloud', 'devops', 'mobile', 'android', 'ios',
    'qa', 'testing', 'sde', 'swe', 'security', 'cyber', 'architect', 'programmer',
    'systems', 'firmware', 'embedded', 'infrastructure', 'platform'
];

function isSingleRoleMatch(job, singleQuery) {
    const qLower = singleQuery.toLowerCase().trim();
    if (!qLower)
        return true;

    // 1. LinkedIn-Grade Semantic Taxonomy Matcher (Handles Software Engineer -> Full Stack, Frontend, Backend, React, etc.)
    const semanticRes = semanticMatchJob(job, singleQuery);
    if (semanticRes.matched) {
        return true;
    }
    if (semanticRes.tier === 'non_tech') {
        return false;
    }

    const titleLower = (job.title || '').toLowerCase();
    const descLower = (job.description || '').toLowerCase();
    const tagsLower = (job.tags || []).join(' ').toLowerCase();

    const queryHasTech = TECH_TITLE_KEYWORDS.some((kw) => qLower.includes(kw)) ||
        /\b(intern|internship|trainee|sde|swe)\b/i.test(qLower);
    const titleHasTech = TECH_TITLE_KEYWORDS.some((kw) => titleLower.includes(kw));

    // 2. Strict Non-Tech Exclusion: Reject food, retail, clinical, and administrative roles
    if (NON_TECH_EXCLUDE.test(titleLower) && !titleHasTech) {
        return false;
    }

    // 3. If the user searched for a tech role, the job TITLE must have tech relevance
    if (queryHasTech && !titleHasTech) {
        const detectedDomain = detectDomainFromQuery(qLower);
        const isIntern = /\b(intern|internship|trainee|co-?op)\b/i.test(qLower);
        if (!detectedDomain || !matchesDomainJob(detectedDomain.domainId, titleLower, isIntern)) {
            return false;
        }
    }

    // 4. Domain query expansion
    const detectedDomain = detectDomainFromQuery(qLower);
    if (detectedDomain) {
        const isIntern = /\b(intern|internship|trainee|co-?op)\b/i.test(qLower);
        if (matchesDomainJob(detectedDomain.domainId, titleLower, isIntern)) {
            return true;
        }
    }

    // 5. Direct checks for Software Engineer Intern & Software Engineer
    if (isSoftwareEngineerInternQuery(qLower)) {
        if (matchesSoftwareEngineerInternRole(titleLower)) {
            return true;
        }
    }
    if (isSoftwareEngineerFullTimeQuery(qLower)) {
        if (matchesSoftwareEngineerFullTimeRole(titleLower)) {
            return true;
        }
    }

    // 6. Normalized title match
    const normTitle = titleLower.replace(/[–—\-]/g, ' ').replace(/\.js\b/g, ' js');
    const normQuery = qLower.replace(/[–—\-]/g, ' ').replace(/\.js\b/g, ' js');
    if (normTitle.includes(normQuery)) {
        return true;
    }

    // 7. Token matching: query keywords must match the job title or tags
    const specificTerms = qLower
        .split(/\s+/)
        .filter((t) => t.length > 2 && !/^(intern|internship|job|jobs|position|trainee|role|junior|senior)$/i.test(t));
    if (specificTerms.length > 0) {
        const titleOrTags = `${titleLower} ${tagsLower}`;
        const matchedInTitleOrTags = specificTerms.some((term) => titleOrTags.includes(term));
        if (!matchedInTitleOrTags) {
            return false;
        }
    }
    return true;
}
export function isJobRoleMatch(jobOrTitle, queryOrRequest) {
    const rawQuery = typeof queryOrRequest === 'string'
        ? queryOrRequest
        : (queryOrRequest?.query || queryOrRequest?.role || '');
    if (!rawQuery || !rawQuery.trim())
        return true;
    const query = rawQuery.trim();
    const job = typeof jobOrTitle === 'string' ? { title: jobOrTitle } : jobOrTitle;

    // Fast-path semantic match
    const directSem = semanticMatchJob(job, query);
    if (directSem.matched) {
        return true;
    }
    if (directSem.tier === 'non_tech') {
        return false;
    }

    const targetText = `${job.title || ''} ${(job.tags || []).join(' ')} ${job.description || ''}`;
    // 1. High-accuracy matching for 20 Software Engineer Intern roles
    if (isSoftwareEngineerInternQuery(query)) {
        if (matchesSoftwareEngineerInternRole(job.title || '') || matchesSoftwareEngineerInternRole(targetText)) {
            return true;
        }
    }
    // 2. High-accuracy matching for 21 Software Engineer roles
    if (isSoftwareEngineerFullTimeQuery(query)) {
        if (matchesSoftwareEngineerFullTimeRole(job.title || '') || matchesSoftwareEngineerFullTimeRole(targetText)) {
            return true;
        }
    }
    // Support comma-separated queries (e.g. "Frontend, Backend, React")
    if (query.includes(',')) {
        const roles = query
            .split(',')
            .map((r) => r.trim())
            .filter(Boolean);
        if (roles.length > 0) {
            return roles.some((r) => isSingleRoleMatch(job, r));
        }
    }
    return isSingleRoleMatch(job, query);
}
export function isJobBatchMatch(job, batchYear) {
    if (!batchYear || batchYear === 'any' || batchYear === 'All Batches')
        return true;
    const yr = String(batchYear);
    if (job.eligibleBatches && Array.isArray(job.eligibleBatches) && job.eligibleBatches.length > 0) {
        return job.eligibleBatches.includes(yr) || job.eligibleBatches.includes('All Batches');
    }
    const text = `${job.title || ''} ${(job.tags || []).join(' ')} ${job.description || ''}`.toLowerCase();
    const batchMention = new RegExp(`(?:\\b(?:batch|class\\s+of|graduat(?:ing|ion|e)s?|eligib(?:le|ility)|pass(?:ing)?\\s*out)\\s*[:\\-–]?\\s*(?:of\\s*)?${yr}\\b|\\b${yr}\\s*(?:batch|class|graduates?|passouts?)\\b)`, 'i');
    if (batchMention.test(text)) {
        return true;
    }
    return false;
}
export function isJobSeniorityMatch(job, seniorityLevel) {
    if (!seniorityLevel || seniorityLevel === 'any')
        return true;
    const titleLower = job.title.toLowerCase();
    const text = `${titleLower} ${(job.tags || []).join(' ')} ${job.description || ''}`.toLowerCase();
    if (seniorityLevel === 'internship') {
        return job.isInternship === true || job.employmentType === 'internship' || /\b(intern|internship|co-?op)\b/i.test(titleLower);
    }
    if (seniorityLevel === 'entry') {
        if (job.seniority === 'entry')
            return true;
        return /\b(entry|junior|jr\.|graduate|fresher|new\s+grad)\b/i.test(titleLower);
    }
    if (seniorityLevel === 'mid') {
        if (job.seniority === 'mid')
            return true;
        return /\b(mid|intermediate)\b/i.test(titleLower);
    }
    if (seniorityLevel === 'senior') {
        if (job.seniority === 'senior' || job.seniority === 'lead')
            return true;
        return /\b(senior|sr\.|lead|principal|staff|manager|director|vp)\b/i.test(titleLower);
    }
    return true;
}
function isGenericRemoteLocation(location) {
    return /^(?:remote|work\s+from\s+home|wfh|anywhere|worldwide|global)(?:[\s,\/-]*(?:remote|work\s+from\s+home|wfh|anywhere|worldwide|global))*$/i.test(String(location || '').trim());
}
export function filterJobsByCriteria(jobs, criteria) {
    const isSpecificLocation = criteria.location &&
        !/^(anywhere|global|worldwide|all|any)$/i.test(String(criteria.location).trim());
    const isSpecificWorkplace = criteria.workplaceType &&
        !['all', 'any'].includes(String(criteria.workplaceType).toLowerCase());
    const isSpecificJobType = criteria.internshipsOnly ||
        (criteria.jobType && !['any', 'all'].includes(String(criteria.jobType).toLowerCase()));
    const isSpecificBatch = criteria.batchYear &&
        !['any', 'all batches'].includes(String(criteria.batchYear).toLowerCase());
    const isSpecificSeniority = criteria.seniorityLevel &&
        !['any', 'all'].includes(String(criteria.seniorityLevel).toLowerCase());

    return jobs.reduce((filtered, job) => {
        const unverifiedFilters = Array.isArray(job.unverifiedFilters)
            ? [...job.unverifiedFilters]
            : [];
        const text = `${job.title || ''} ${(job.tags || []).join(' ')} ${job.description || ''}`;
        if (!Number.isFinite(Date.parse(job.postedAt || job.postedDate || ''))) {
            unverifiedFilters.push('posted date');
        }
        const hasJobTypeEvidence = Boolean(
            (job.employmentType && job.employmentType !== 'unknown') ||
            job.isInternship === true ||
            /\b(intern(ship)?|co-?op|trainee|apprentice|fellow|full[- ]time|part[- ]time|contract|freelance|temporary|permanent)\b/i.test(text)
        );
        const hasLocationEvidence = Boolean(job.location && job.location.trim());
        const requestsRemoteLocation = /\b(remote|wfh|work from home|telecommute)\b/i.test(String(criteria.location || ''));
        const hasGeographicEvidence = hasLocationEvidence &&
            (!isGenericRemoteLocation(job.location) || requestsRemoteLocation);
        const hasWorkplaceEvidence = typeof job.remote === 'boolean' ||
            /\b(remote|wfh|work from home|hybrid|on[- ]?site|in[- ]office|office[- ]based)\b/i.test(text);
        const hasBatchEvidence = Boolean(
            (Array.isArray(job.eligibleBatches) && job.eligibleBatches.length > 0) ||
            /\b(?:batch|class\s+of|graduat(?:ing|ion|e)s?|eligib(?:le|ility)|pass(?:ing)?\s*out)\s*[:\-–]?\s*(?:of\s*)?(202[3-9]|2030)\b|\b(202[3-9]|2030)\s*(?:batch|class|graduates?|passouts?)\b/i.test(text) ||
            /\b(202[3-9]|2030)\b/.test(job.eligibleBatchText || '')
        );
        const hasSeniorityEvidence = Boolean(
            job.seniority ||
            /\b(intern|junior|jr\.|entry|graduate|fresher|new grad|mid[- ]level|intermediate|senior|sr\.|lead|principal|staff|manager|director|vp|head|architect)\b/i.test(text)
        );

        if (isSpecificJobType) {
            if (!hasJobTypeEvidence) {
                unverifiedFilters.push('job type');
            }
            else if (!isJobTypeMatch(job, criteria.jobType, criteria.internshipsOnly)) {
                return filtered;
            }
        }
        if (isSpecificLocation) {
            if (!hasGeographicEvidence) {
                unverifiedFilters.push('location');
            }
            else if (!isJobLocationMatch(job.location, job.remote, criteria.location, false)) {
                return filtered;
            }
        }
        if (criteria.remoteOnly) {
            if (!hasWorkplaceEvidence) {
                unverifiedFilters.push('workplace');
            }
            else if (!isJobLocationMatch(job.location, job.remote, criteria.location, true)) {
                return filtered;
            }
        }
        if (isSpecificWorkplace) {
            if (!hasWorkplaceEvidence) {
                unverifiedFilters.push('workplace');
            }
            else if (!isJobWorkplaceMatch(job, criteria.workplaceType)) {
                return filtered;
            }
        }
        if (!isJobRoleMatch(job, criteria.query))
            return filtered;
        if (isSpecificBatch) {
            if (!hasBatchEvidence) {
                unverifiedFilters.push('batch');
            }
            else if (!isJobBatchMatch(job, criteria.batchYear)) {
                return filtered;
            }
        }
        if (isSpecificSeniority) {
            if (!hasSeniorityEvidence) {
                unverifiedFilters.push('seniority');
            }
            else if (!isJobSeniorityMatch(job, criteria.seniorityLevel)) {
                return filtered;
            }
        }
        const result = { ...job };
        if (unverifiedFilters.length > 0) {
            result.unverifiedFilters = [...new Set(unverifiedFilters)];
        }
        filtered.push(result);
        return filtered;
    }, []);
}
export const filterJobsStrict = filterJobsByCriteria;
/**
 * Detects duplicates across aggregated job boards.
 * Groups by normalized company and title, assigns duplicate metadata,
 * and prefers direct ATS sources over scrapers/aggregators.
 */
export function detectDuplicateJobs(jobs) {
    const seenClusters = new Map();
    let duplicatesFound = 0;
    for (const job of jobs) {
        const normCompany = (job.company || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const normTitle = (job.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const clusterKey = `${normCompany}__${normTitle}`;
        const existing = seenClusters.get(clusterKey);
        if (!existing) {
            job.duplicateCount = 0;
            seenClusters.set(clusterKey, job);
        }
        else {
            duplicatesFound++;
            job.duplicateOf = existing.id;
            existing.duplicateCount = (existing.duplicateCount || 0) + 1;
            // Prefer official ATS sources over aggregator/guest boards
            const isCurrentATS = ['greenhouse', 'lever', 'ashby'].includes(job.source);
            const isExistingATS = ['greenhouse', 'lever', 'ashby'].includes(existing.source);
            if (isCurrentATS && !isExistingATS) {
                seenClusters.set(clusterKey, job);
            }
        }
    }
    return {
        uniqueJobs: Array.from(seenClusters.values()),
        duplicatesFound,
    };
}
/**
 * Live HTTP URL validator for original job postings.
 * Ensures that clicking a job opens the actual verified live job posting,
 * and detects stale, expired (404/410), or anti-bot blocked postings.
 */
export async function verifyJobUrlLive(url) {
    const cleanUrl = cleanCanonicalUrl(url);
    const startTime = Date.now();
    try {
        await assertSafeUrl(cleanUrl);
    } catch (ssrfErr) {
        return {
            verified: false,
            status: 'unverified',
            latencyMs: 0,
            reason: `SSRF blocked: ${ssrfErr.message}`,
        };
    }
    try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 6000);
        const res = await fetch(cleanUrl, {
            method: 'HEAD',
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            },
            redirect: 'follow',
            signal: controller.signal,
        });
        clearTimeout(timeout);
        const latencyMs = Date.now() - startTime;
        if (res.status === 404 || res.status === 410) {
            return {
                verified: false,
                status: 'expired',
                httpStatus: res.status,
                latencyMs,
                reason: 'Original posting is closed or deleted (HTTP 404/410)',
            };
        }
        if (res.ok || res.status === 403 || res.status === 406) {
            // 403 or 406 indicates bot-protection challenge on target site (e.g. LinkedIn, Cloudflare)
            const isBlocked = res.status === 403 || res.status === 406;
            return {
                verified: !isBlocked,
                status: isBlocked ? 'unverified' : 'verified_active',
                httpStatus: res.status,
                finalUrl: res.url,
                isRedirected: res.url !== cleanUrl,
                latencyMs,
                reason: isBlocked ? 'Target board challenged verification request (unverified)' : 'Confirmed active live URL',
            };
        }
        return {
            verified: false,
            status: 'unverified',
            httpStatus: res.status,
            latencyMs,
            reason: `HTTP status ${res.status}`,
        };
    }
    catch (err) {
        return {
            verified: false,
            status: 'unverified',
            latencyMs: Date.now() - startTime,
            reason: err.name === 'AbortError' ? 'Verification request timed out (>6s)' : err.message,
        };
    }
}
