import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { extractJsonLdJobs, detectEmbeddedAtsUrls, extractNextDataJobs } from '../scrape/career-pages.js';
import { createApp } from '../app.js';
import { closeDb } from '../store/db.js';

describe('Direct Company Career Page Scraper & Anti-Hallucination Gate', () => {
    let app;
    beforeAll(() => {
        process.env.DB_PATH = './data/test-career-scraper.db';
        app = createApp();
    });
    afterAll(() => {
        closeDb();
    });

    it('extracts valid Schema.org JobPosting JSON-LD without fabricating salary', () => {
        const html = `
        <html><head>
        <script type="application/ld+json">
        {
          "@context": "https://schema.org/",
          "@type": "JobPosting",
          "title": "Software Engineer Intern",
          "description": "<p>Build distributed backend APIs with Node.js and TypeScript in Bengaluru.</p>",
          "datePosted": "2026-11-20",
          "validThrough": "2099-12-31",
          "employmentType": "INTERN",
          "hiringOrganization": { "@type": "Organization", "name": "Acme Corp" },
          "jobLocation": {
            "@type": "Place",
            "address": { "@type": "PostalAddress", "addressLocality": "Bengaluru", "addressCountry": "IN" }
          },
          "url": "https://acme.com/careers/swe-intern"
        }
        </script>
        </head><body></body></html>`;

        const jobs = extractJsonLdJobs(html, 'https://acme.com/careers', 'Acme');
        expect(jobs).toHaveLength(1);
        expect(jobs[0].title).toBe('Software Engineer Intern');
        expect(jobs[0].company).toBe('Acme Corp');
        expect(jobs[0].source).toBe('company_career');
        expect(jobs[0].extractionMethod).toBe('json-ld');
        expect(jobs[0].salaryMin).toBeUndefined();
        expect(jobs[0].salaryMax).toBeUndefined();
        expect(jobs[0].location).toContain('Bengaluru');
    });

    it('rejects expired validThrough, closed text, and off-domain spam links', () => {
        const html = `
        <html><head>
        <script type="application/ld+json">
        [
          {
            "@type": "JobPosting",
            "title": "Expired Role",
            "description": "Long enough description for validation check.",
            "validThrough": "2020-01-01",
            "url": "https://acme.com/careers/expired"
          },
          {
            "@type": "JobPosting",
            "title": "Closed Role",
            "description": "Sorry, this role is no longer accepting applications at this time.",
            "validThrough": "2099-01-01",
            "url": "https://acme.com/careers/closed"
          },
          {
            "@type": "JobPosting",
            "title": "Off-domain Spam",
            "description": "Valid length description that redirects to an untrusted ad site.",
            "validThrough": "2099-01-01",
            "url": "https://evil-spam-board.example/jobs/123"
          }
        ]
        </script>
        </head><body></body></html>`;

        const jobs = extractJsonLdJobs(html, 'https://acme.com/careers', 'Acme');
        expect(jobs).toHaveLength(0);
    });

    it('detects embedded Enterprise & Startup ATS portals (Workday, Greenhouse, Darwinbox)', () => {
        const html = `
          <iframe src="https://acme.wd5.myworkdayjobs.com/en-US/AcmeCareers"></iframe>
          <a href="https://boards.greenhouse.io/acme">Apply</a>
          <a href="https://acme.darwinbox.in/ms/candidate/careers/openings">India Careers</a>
        `;
        const detected = detectEmbeddedAtsUrls(html, 'https://acme.com/careers');
        const types = detected.map((d) => d.type);
        expect(types).toContain('workday');
        expect(types).toContain('greenhouse');
        expect(types).toContain('darwinbox');
    });

    it('extracts jobs from Next.js __NEXT_DATA__ hydration state while filtering nav links', () => {
        const html = `
        <html><head></head><body>
        <script id="__NEXT_DATA__" type="application/json">
        {
          "props": {
            "pageProps": {
              "jobs": [
                { "title": "Backend Engineer", "url": "https://acme.com/careers/backend-eng", "location": "Remote" },
                { "title": "About Us", "url": "https://acme.com/about" }
              ]
            }
          }
        }
        </script>
        </body></html>`;
        const jobs = extractNextDataJobs(html, 'https://acme.com/careers', 'Acme');
        expect(jobs).toHaveLength(1);
        expect(jobs[0].title).toBe('Backend Engineer');
        expect(jobs[0].extractionMethod).toBe('next-data');
        expect(jobs[0].remote).toBe(true);
    });

    it('POST /api/jobs/career-scan blocks SSRF localhost and cloud metadata IPs', async () => {
        const resLocal = await request(app)
            .post('/api/jobs/career-scan')
            .send({ companyUrl: 'http://127.0.0.1:8080/careers' });
        expect(resLocal.status).toBe(400);

        const resMeta = await request(app)
            .post('/api/jobs/career-scan')
            .send({ companyUrl: 'http://169.254.169.254/latest/meta-data' });
        expect(resMeta.status).toBe(400);
    });
});
