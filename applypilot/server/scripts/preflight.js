import 'dotenv/config';
import { runPreflightChecks } from '../observability/preflight.js';

const live = process.argv.includes('--live');
const report = await runPreflightChecks({ live });

console.log(`\n[PreFlight] Completed in ${report.durationMs}ms`);
console.log(`  Core & Security : ${report.summary.core}`);
console.log(`  Filters         : ${report.summary.filters}`);
console.log(`  UI Mappings     : ${report.summary.uiPlatformMappings}`);
console.log(`  Platform Checks : ${report.summary.platformContracts}`);

if (!report.ok) {
    const failedCore = report.core.filter((c) => !c.ok);
    const failedFilters = report.filters.filter((f) => !f.ok);
    const failedMappings = report.platforms.uiMappings.filter((m) => !m.ok);
    const failedPlatforms = report.platforms.platformContracts.filter((p) => !p.ok);
    console.error('[PreFlight] FAILURES:', { failedCore, failedFilters, failedMappings, failedPlatforms });
    process.exit(1);
}

if (report.platforms.liveResults) {
    console.log(`  Live Reachable  : ${report.summary.liveReachable} (${report.summary.liveWith24hJobs} with <24h jobs)`);
    for (const r of report.platforms.liveResults) {
        const badge = r.ok ? (r.under24hCount > 0 ? 'LIVE ' : 'OK(0)') : 'FAIL ';
        console.log(`    [${badge}] ${r.key.padEnd(16)} raw=${String(r.rawCount).padStart(2)} 24h=${String(r.under24hCount).padStart(2)} (${r.durationMs}ms)${r.error ? ' - ' + r.error : ''}`);
    }
}

console.log('[PreFlight] ALL REQUIRED CHECKS PASSED.\n');
process.exit(0);
