import { describe, it, expect } from 'vitest';
import { glassdoor } from '../scrape/glassdoor.js';
import { validateJobPosting } from '../scrape/validator.js';

describe('Glassdoor Real-Time Job & Internship Scraper', () => {
    it('initializes and exports glassdoor scraper function', () => {
        expect(typeof glassdoor).toBe('function');
    });

    it('validates glassdoor jobs against strict anti-hallucination contracts', () => {
        const sampleJob = {
            id: 'glassdoor_test_1',
            title: 'Junior Software Engineer (2026 Batch)',
            company: 'Klarna',
            location: 'Stockholm, Sweden',
            url: 'https://www.glassdoor.com/job-listing/junior-software-engineer-klarna-JV_IC2230489_KO0,24_KE25,31.htm',
            applyUrl: 'https://www.glassdoor.com/job-listing/junior-software-engineer-klarna-JV_IC2230489_KO0,24_KE25,31.htm',
            source: 'glassdoor',
            workplace: 'Hybrid',
            remote: false,
            postedAt: new Date().toISOString(),
            eligibleBatches: ['2026', '2027', '2028', '2029'],
            description: 'Exciting opportunity for junior software engineers in Stockholm.',
        };

        const res = validateJobPosting(sampleJob);
        expect(res.valid).toBe(true);
        expect(res.job.source).toBe('glassdoor');
        expect(res.job.salary).toBeUndefined(); // Zero-hallucination Rule 1.1
        expect(res.job.company).toBe('Klarna');
    });

    it('rejects fake/dummy slugs even under glassdoor source', () => {
        const fakeJob = {
            id: 'glassdoor_fake',
            title: 'Fake Developer',
            company: 'FakeCo',
            url: 'https://www.glassdoor.com/job-listings-software-engineer-intern-zomato',
            source: 'glassdoor',
        };
        const res = validateJobPosting(fakeJob);
        expect(res.valid).toBe(false);
    });
});
