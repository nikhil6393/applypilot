import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { runPreflightChecks } from '../observability/preflight.js';
import { healthRouter } from '../routes/health.js';

describe('Startup Preflight System (Core, All Filters & All Platforms)', () => {
    it('passes all core, filter, UI mapping, and platform contract checks', async () => {
        const report = await runPreflightChecks({ live: false });
        expect(report.ok).toBe(true);
        expect(report.core.every((c) => c.ok)).toBe(true);
        expect(report.filters.every((f) => f.ok)).toBe(true);
        expect(report.platforms.uiMappings.every((m) => m.ok)).toBe(true);
        expect(report.platforms.platformContracts.every((p) => p.ok)).toBe(true);
    });

    it('exposes /api/health/diagnostics with full check report', async () => {
        const app = express();
        app.use('/api/health', healthRouter);
        const res = await request(app).get('/api/health/diagnostics');
        expect(res.status).toBe(200);
        expect(res.body.ok).toBe(true);
        expect(res.body.summary).toBeDefined();
        expect(res.body.filters.length).toBeGreaterThanOrEqual(8);
        expect(res.body.platforms.platformContracts.length).toBeGreaterThanOrEqual(15);
    });
});
