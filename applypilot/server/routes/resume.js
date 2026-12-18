import { Router } from 'express';
import { getResume, setResume } from '../store/resume.js';
import { parseResumeText, parseResumePdf, parseResumeDocx } from '../ai/resume-parser.js';
import { evaluateResumeAts } from '../scoring/ats-scorer.js';
import { defaultAtsScorerV2, sanitizeLatex } from '@applypilot/parsing';
import { tokenize, inverseDocumentFrequency, vectorize, cosineSimilarity } from '../scoring/tfidf.js';
import { computeSkillGapReport } from '../scoring/skill-gap.js';
import { uploadResumeToCloudinary } from '../storage/cloudinary.js';
import { generateStrictDocx } from '../export/docx-resume.js';
import { generateStrictPdf } from '../export/pdf-resume.js';
export const resumeRouter = Router();

// Static list of strong action verbs for deterministic bullet suggestions
const STRONG_VERBS = [
    'Engineered', 'Built', 'Designed', 'Implemented', 'Developed',
    'Deployed', 'Automated', 'Optimized', 'Architected', 'Delivered',
    'Reduced', 'Increased', 'Improved', 'Launched', 'Migrated',
    'Refactored', 'Integrated', 'Scaled', 'Shipped', 'Led',
];
const WEAK_OPENERS = /^(responsible for|worked on|helped|assisted|duties included|participated in)/i;
function deterministicBulletSuggestion(bullet, keyword) {
    let improved = bullet;
    if (WEAK_OPENERS.test(bullet)) {
        const verb = STRONG_VERBS[bullet.length % STRONG_VERBS.length]; // deterministic pick
        improved = `${verb} ${bullet.replace(WEAK_OPENERS, '').trim()}`;
    }
    if (keyword && !improved.toLowerCase().includes(keyword.toLowerCase())) {
        improved = improved.replace(/\.$/, '') + ` using ${keyword}.`;
    }
    return improved.trim();
}
import { getDb } from '../store/db.js';
import { getSessionUser } from '../security/auth.js';
import { supabase } from '../store/supabase.js';

function getSavedResume(req) {
    const userId = req.user?.id;
    if (userId) {
        const row = getDb().prepare('SELECT profile_json FROM users WHERE id = ?').get(userId);
        if (row) {
            try {
                const resume = JSON.parse(row.profile_json).savedResume;
                if (resume) return resume;
            } catch {}
        }
        const candidate = getDb().prepare('SELECT profile_json FROM candidate_profiles WHERE id = ?').get(userId);
        if (candidate) {
            try { return JSON.parse(candidate.profile_json); } catch {}
        }
        return null;
    }
    return process.env.NODE_ENV === 'test' ? getResume() : null;
}

function syncResumeToProfile(resume, req) {
    if (!resume) return null;
    try {
        const db = getDb();
        const now = new Date().toISOString();
        let userId = req.user?.id;
        const authHeader = req.headers?.authorization;
        if (!userId && authHeader) {
            try {
                const token = authHeader.replace(/^Bearer\s+/i, '').trim();
                const sessionUser = getSessionUser(token);
                if (sessionUser?.id) {
                    userId = sessionUser.id;
                    req.user = sessionUser;
                }
            } catch {}
        }
        if (!userId && process.env.NODE_ENV === 'test') {
            userId = 'default';
        }
        if (!userId) return null;

        let updatedProfile = null;
        if (userId) {
            // Update user profile_json
            const row = db.prepare('SELECT profile_json FROM users WHERE id = ?').get(userId);
            if (row) {
                const uProfile = JSON.parse(row.profile_json);
                uProfile.savedResume = resume;
                if (resume.name && resume.name !== 'Candidate') uProfile.name = resume.name;
                const effectiveRole = resume.targetRole || resume.roleTitle || resume.title || uProfile.roleTitle || uProfile.targetRole;
                if (effectiveRole) {
                    uProfile.roleTitle = effectiveRole;
                    uProfile.targetRole = effectiveRole;
                }
                const phone = resume.contact?.phone || resume.phone;
                if (phone) uProfile.phone = phone;
                const location = resume.contact?.location || resume.location;
                if (location) uProfile.location = location;
                const linkedin = resume.contact?.linkedin || resume.linkedin;
                if (linkedin) uProfile.linkedin = linkedin;
                const github = resume.contact?.github || resume.github;
                if (github) uProfile.github = github;
                const portfolio = resume.contact?.portfolio || resume.portfolio;
                if (portfolio) uProfile.portfolio = portfolio;
                if (resume.college) uProfile.college = resume.college;
                if (resume.degree) uProfile.degree = resume.degree;
                if (resume.gradBatch) uProfile.gradBatch = resume.gradBatch;
                if (resume.summary) {
                    uProfile.headline = resume.summary;
                    uProfile.bio = resume.summary;
                }
                if (resume.skills && Array.isArray(resume.skills)) {
                    const skillMap = new Map();
                    resume.skills.forEach((s) => {
                        const str = typeof s === 'string' ? s : s?.name;
                        if (str) {
                            const trimmed = str.trim();
                            const lower = trimmed.toLowerCase();
                            // Canonicalize common skills
                            const canonicalLookup = {
                                'c++': 'C++', 'c#': 'C#', javascript: 'JavaScript', typescript: 'TypeScript',
                                python: 'Python', java: 'Java', golang: 'Go', rust: 'Rust', php: 'PHP',
                                ruby: 'Ruby', swift: 'Swift', kotlin: 'Kotlin', html: 'HTML', css: 'CSS',
                                react: 'React', reactjs: 'React', 'react.js': 'React', vue: 'Vue.js',
                                vuejs: 'Vue.js', 'vue.js': 'Vue.js', angular: 'Angular', 'node.js': 'Node.js',
                                nodejs: 'Node.js', node: 'Node.js', express: 'Express', 'express.js': 'Express',
                                'next.js': 'Next.js', nextjs: 'Next.js', 'tailwind css': 'Tailwind CSS',
                                tailwindcss: 'Tailwind CSS', tailwind: 'Tailwind CSS', docker: 'Docker',
                                kubernetes: 'Kubernetes', git: 'Git', sql: 'SQL', postgresql: 'PostgreSQL',
                                postgres: 'PostgreSQL', mysql: 'MySQL', mongodb: 'MongoDB', redis: 'Redis',
                                aws: 'AWS', gcp: 'GCP', azure: 'Azure', graphql: 'GraphQL', linux: 'Linux',
                            };
                            const norm = canonicalLookup[lower] || (trimmed.charAt(0).toUpperCase() + trimmed.slice(1));
                            if (!skillMap.has(lower)) {
                                skillMap.set(lower, norm);
                            }
                        }
                    });
                    uProfile.skills = Array.from(skillMap.values());
                }
                uProfile.preferences = {
                    ...(uProfile.preferences || {}),
                    targetRole: effectiveRole,
                    defaultLocation: uProfile.location,
                    defaultBatch: uProfile.gradBatch || '2026',
                    graduationBatch: uProfile.gradBatch || '2026',
                    jobType: (/intern/i.test(effectiveRole) || ['2027', '2028', '2029'].includes(uProfile.gradBatch)) ? 'Internship' : 'Full Time',
                };
                db.prepare('UPDATE users SET profile_json = ? WHERE id = ?').run(JSON.stringify(uProfile), userId);
                updatedProfile = uProfile;
            }
        }
        // Sync candidate_profiles table
        const candidateRow = db.prepare('SELECT id, profile_json FROM candidate_profiles WHERE id = ?').get(userId);
        if (candidateRow) {
            let pJson = {};
            try { pJson = JSON.parse(candidateRow.profile_json); } catch {}
            const merged = { ...pJson, ...resume, hasResume: true, targetRole: resume.targetRole || resume.title || pJson.targetRole || 'Software Engineer' };
            db.prepare('UPDATE candidate_profiles SET profile_json = ?, raw_text = ?, updated_at = ? WHERE id = ?')
              .run(JSON.stringify(merged), resume.rawText || '', now, userId);
        } else {
            db.prepare('INSERT INTO candidate_profiles (id, profile_json, raw_text, target_role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
              .run(userId, JSON.stringify({ ...resume, hasResume: true }), resume.rawText || '', resume.targetRole || resume.title || 'Software Engineer', now, now);
        }

        // Cloud persistence sync (Supabase / Postgres)
        if (supabase.isConfigured() && updatedProfile) {
            supabase.from('users').upsert({
                id: userId,
                name: updatedProfile.name,
                role_title: updatedProfile.roleTitle,
                profile_json: JSON.stringify(updatedProfile),
                last_login: new Date().toISOString()
            }).catch(e => console.warn('[Supabase User Resume Sync]:', e.message));

            supabase.from('candidate_profiles').upsert({
                id: userId,
                target_role: updatedProfile.roleTitle,
                raw_text: resume.rawText || '',
                profile_json: JSON.stringify(updatedProfile),
                updated_at: new Date().toISOString()
            }).catch(e => console.warn('[Supabase Profile Resume Sync]:', e.message));
        }
        return updatedProfile;
    } catch (e) {
        console.warn('[resume-sync] Warning syncing resume to profile:', e.message);
        return null;
    }
}

resumeRouter.get('/', (req, res) => {
    const r = getSavedResume(req);
    if (!r)
        return res.json({ resume: null, success: true, data: null });
    res.json({ resume: r, success: true, data: r });
});

resumeRouter.post('/', (req, res) => {
    const r = req.body?.resume || req.body;
    if (!r || typeof r !== 'object') {
        return res.status(400).json({ success: false, error: 'Valid resume object required' });
    }
    setResume(r);
    syncResumeToProfile(r, req);
    res.json({ success: true, resume: r, data: r });
});

resumeRouter.put('/', (req, res) => {
    const r = req.body?.resume || req.body;
    if (!r || typeof r !== 'object') {
        return res.status(400).json({ success: false, error: 'Valid resume object required' });
    }
    setResume(r);
    syncResumeToProfile(r, req);
    res.json({ success: true, resume: r, data: r });
});
resumeRouter.get('/ats', (req, res) => {
    const r = getSavedResume(req);
    if (!r)
        return res.status(400).json({ success: false, error: 'No resume uploaded yet' });
    const report = evaluateResumeAts(r);
    res.json({ success: true, report, data: report });
});
resumeRouter.post('/ats', (req, res) => {
    const resume = (req.body?.resume || req.body);
    if (!resume || typeof resume !== 'object') {
        return res.status(400).json({ success: false, error: 'Valid resume object required' });
    }
    const report = evaluateResumeAts(resume);
    res.json({ success: true, report, data: report });
});
// Full scoring endpoint used by Resume Studio (§23 & ResumeBuilderSection)
resumeRouter.post('/score/full', (req, res) => {
    const resume = (req.body?.resume || req.body);
    if (!resume || typeof resume !== 'object') {
        return res.status(400).json({ success: false, error: 'Valid resume object required' });
    }
    const report = evaluateResumeAts(resume);
    res.json({ success: true, report, data: report });
});
resumeRouter.get('/ats-v2', (req, res) => {
    const r = getSavedResume(req);
    if (!r)
        return res.status(400).json({ success: false, error: 'No resume uploaded yet' });
    const canonical = {
        fullName: r.fullName,
        email: r.email,
        phone: r.phone,
        skills: (r.skills || []).map((s) => ({ name: s })),
        experience: (r.experience || []).map((e) => ({
            company: e.company,
            title: e.title,
            bullets: e.bullets || [],
        })),
        education: (r.education || []).map((ed) => ({
            degree: ed.degree,
            institution: ed.institution || ed.school,
        })),
        projects: [],
        certifications: [],
    };
    const reportV2 = defaultAtsScorerV2.evaluate(canonical);
    res.json({ success: true, report: reportV2, data: reportV2 });
});
resumeRouter.post('/ats-v2', (req, res) => {
    const resume = (req.body?.resume || req.body);
    if (!resume || typeof resume !== 'object') {
        return res.status(400).json({ success: false, error: 'Valid resume object required' });
    }
    const canonical = {
        fullName: resume.fullName,
        email: resume.email,
        phone: resume.phone,
        skills: (resume.skills || []).map((s) => ({ name: s })),
        experience: (resume.experience || []).map((e) => ({
            company: e.company,
            title: e.title,
            bullets: e.bullets || [],
        })),
        education: (resume.education || []).map((ed) => ({
            degree: ed.degree,
            institution: ed.institution || ed.school,
        })),
        projects: [],
        certifications: [],
    };
    const reportV2 = defaultAtsScorerV2.evaluate(canonical);
    res.json({ success: true, report: reportV2, data: reportV2 });
});
// Targeted match comparison between resume and job description (TF-IDF + Cosine)
resumeRouter.post('/targeted-match', async (req, res) => {
    try {
        const { resume, jobDescription, targetKeywords } = req.body;
        if (!resume)
            return res.status(400).json({ error: 'resume required' });
        if (!jobDescription && (!targetKeywords || targetKeywords.length === 0)) {
            return res.status(400).json({ error: 'jobDescription or targetKeywords required' });
        }
        const jdText = [
            jobDescription || '',
            Array.isArray(targetKeywords) ? targetKeywords.join(' ') : targetKeywords || '',
        ].join(' ');
        const resumeText = [
            resume.summary || '',
            (resume.experience || []).flatMap((e) => e.bullets || []).join(' '),
            (resume.projects || []).flatMap((p) => p.bullets || []).join(' '),
            Object.values(resume.skills || {}).flat().join(' '),
            (resume.target_keywords || []).join(' '),
        ].join(' ');
        const resumeTokens = tokenize(resumeText);
        const jdTokens = tokenize(jdText);
        const idf = inverseDocumentFrequency([resumeTokens, jdTokens]);
        const resumeVec = vectorize(resumeTokens, idf);
        const jdVec = vectorize(jdTokens, idf);
        const similarity = cosineSimilarity(resumeVec, jdVec);
        const relevancyScore = Math.round(Math.min(100, similarity * 180));
        const resumeSet = new Set(resumeTokens);
        const jdSet = new Set(jdTokens);
        const matchedKeywords = [];
        const missingKeywords = [];
        for (const token of jdSet) {
            if (token.length < 3)
                continue;
            if (resumeSet.has(token)) {
                matchedKeywords.push(token);
            }
            else {
                missingKeywords.push(token);
            }
        }
        const sortByLength = (a, b) => b.length - a.length;
        const topMatched = matchedKeywords.sort(sortByLength).slice(0, 20);
        const topMissing = missingKeywords.sort(sortByLength).slice(0, 15);
        res.json({
            relevancyScore,
            matchedKeywords: topMatched,
            missingKeywords: topMissing,
            breakdown: [],
            source: 'tfidf-cosine-v1',
        });
    }
    catch (e) {
        res.status(500).json({ error: e.message || 'Targeted match failed' });
    }
});
// Truth-anchored AI magic write for resume bullets
resumeRouter.post('/magic-write', async (req, res) => {
    try {
        const { resume, bullet, keyword } = req.body;
        if (!resume)
            return res.status(400).json({ error: 'resume required' });
        if (!bullet || typeof bullet !== 'string')
            return res.status(400).json({ error: 'bullet string required' });
        const improved = deterministicBulletSuggestion(bullet, keyword);
        const suggestions = [{ text: improved, confidence: 'rule-based' }];
        // If the original had no metric, prompt the user to add one (never fabricate)
        const hints = [];
        if (!/\d/.test(bullet)) {
            hints.push('Add a metric to strengthen this bullet — e.g. "reduced load time by 40%", "served 10k users", "cut errors by 3x".');
        }
        res.json({ suggestions, source: 'deterministic-v2', guardrail: 'truth-anchored', hints });
    }
    catch (e) {
        res.status(500).json({ error: e.message || 'Bullet improvement failed' });
    }
});
// Auto-fix diff generator (never auto-saves)
resumeRouter.post('/autofix', async (req, res) => {
    try {
        const { resume } = req.body;
        if (!resume)
            return res.status(400).json({ error: 'resume required' });
        const report = evaluateResumeAts(resume);
        const weakBullets = (report.bulletFeedback || [])
            .filter((b) => b.status === 'can_improve')
            .slice(0, 8);
        const diff = [];
        for (const fb of weakBullets) {
            let improved = fb.bullet;
            if (!fb.hasActionVerb) {
                improved = `Engineered ${fb.bullet.charAt(0).toLowerCase() + fb.bullet.slice(1)}`;
            }
            if (improved !== fb.bullet && improved.length > 10) {
                diff.push({
                    id: `change-${diff.length}`,
                    type: 'bullet',
                    section: fb.section,
                    before: fb.bullet,
                    after: improved,
                    rationale: fb.suggestion,
                    accepted: false,
                });
            }
        }
        res.json({
            diff,
            totalChanges: diff.length,
            warning: 'Never auto-applied. Candidate must explicitly review and accept each diff.',
        });
    }
    catch (e) {
        res.status(500).json({ error: e.message || 'Autofix failed' });
    }
});
// Clean LaTeX export with hyperlink and hierarchy preservation (§23)
resumeRouter.post('/export/latex', (req, res) => {
    try {
        const { latex } = req.body;
        if (!latex || typeof latex !== 'string') {
            return res.status(400).json({ error: 'LaTeX source required' });
        }
        const sanitized = sanitizeLatex(latex);
        res.json({
            success: true,
            sanitized,
        });
    }
    catch (e) {
        res.status(500).json({ error: e.message || 'Export failed' });
    }
});
// ── Skill-Gap Analysis ────────────────────────────────────────────────────
// POST /api/resume/skill-gap
// Compares resume against job description and returns a structured gap report.
resumeRouter.post('/skill-gap', (req, res) => {
    try {
        const { resume, jobDescription, targetRole } = req.body;
        if (!resume || typeof resume !== 'object') {
            return res.status(400).json({ success: false, error: 'Valid resume object required' });
        }
        if (!jobDescription || typeof jobDescription !== 'string' || jobDescription.trim().length < 20) {
            return res.status(400).json({ success: false, error: 'jobDescription string (min 20 chars) required' });
        }
        const report = computeSkillGapReport(resume, jobDescription, targetRole);
        res.json({ success: true, report });
    }
    catch (e) {
        res.status(500).json({ success: false, error: e.message || 'Skill gap analysis failed' });
    }
});

import rateLimit from 'express-rate-limit';

const parseRateLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 15,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many resume parse requests. Please wait a moment before trying again.' },
    skip: () => process.env.NODE_ENV === 'test',
});

resumeRouter.post('/parse', parseRateLimiter, async (req, res) => {
    try {
        const body = req.body;
        let parsed;
        let fileBuffer = null;
        let fileName = body.fileName || 'resume';
        let mimeType = body.mimeType || '';
        const cleanB64 = (raw) => (raw || '').replace(/^data:[^;]+;base64,/, '');
        if (typeof body.text === 'string' && body.text.trim().length > 0) {
            parsed = await parseResumeText(body.text);
        }
        else if (body.pdfBase64 ||
            (body.fileData && body.mimeType?.includes('pdf')) ||
            body.fileName?.toLowerCase().endsWith('.pdf')) {
            fileBuffer = Buffer.from(cleanB64(body.pdfBase64 || body.fileData), 'base64');
            if (!fileName.toLowerCase().endsWith('.pdf')) fileName = fileName.replace(/\.[^.]+$/, '') + '.pdf';
            parsed = await parseResumePdf(fileBuffer);
        }
        else if (body.docxBase64 ||
            (body.fileData &&
                (body.mimeType?.includes('word') || body.fileName?.toLowerCase().endsWith('.docx')))) {
            fileBuffer = Buffer.from(cleanB64(body.docxBase64 || body.fileData), 'base64');
            if (!fileName.toLowerCase().endsWith('.docx')) fileName = fileName.replace(/\.[^.]+$/, '') + '.docx';
            parsed = await parseResumeDocx(fileBuffer);
        }
        else if (body.fileData) {
            fileBuffer = Buffer.from(cleanB64(body.fileData), 'base64');
            try {
                parsed = await parseResumePdf(fileBuffer);
                if (!fileName.toLowerCase().endsWith('.pdf')) fileName = fileName.replace(/\.[^.]+$/, '') + '.pdf';
            }
            catch {
                try {
                    parsed = await parseResumeDocx(fileBuffer);
                    if (!fileName.toLowerCase().endsWith('.docx')) fileName = fileName.replace(/\.[^.]+$/, '') + '.docx';
                }
                catch {
                    const rawStr = fileBuffer.toString('utf-8');
                    if (rawStr.startsWith('%PDF') || rawStr.startsWith('PK\u0003\u0004')) {
                        throw new Error("Cannot parse binary PDF/DOCX as raw text.");
                    }
                    parsed = await parseResumeText(rawStr);
                    fileBuffer = null; // plain text — nothing to store on Cloudinary
                }
            }
        }
        else {
            return res.status(400).json({
                success: false,
                error: 'Provide one of: text (.tex supported), pdfBase64, docxBase64, or fileData',
            });
        }
        // ── Cloudinary upload (non-blocking, best-effort) ──────────────────────────
        let cloudinaryUrl = null;
        let cloudinaryPublicId = null;
        if (fileBuffer && process.env.CLOUDINARY_API_SECRET &&
            process.env.CLOUDINARY_API_SECRET !== 'YOUR_API_SECRET_HERE') {
            try {
                const authHeader = req.headers.authorization;
                let userId = 'anonymous';
                if (authHeader) {
                    const { getSessionUser } = await import('../security/auth.js');
                    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
                    userId = getSessionUser(token)?.id || 'anonymous';
                }
                const result = await uploadResumeToCloudinary(fileBuffer, fileName, mimeType, userId);
                cloudinaryUrl = result.url;
                cloudinaryPublicId = result.publicId;
                parsed.cloudinaryUrl = cloudinaryUrl;
                parsed.cloudinaryPublicId = cloudinaryPublicId;
                parsed.fileName = fileName;
                console.log(`[Cloudinary] Resume uploaded: ${cloudinaryUrl}`);
            } catch (uploadErr) {
                console.warn('[Cloudinary] Upload failed (non-fatal):', uploadErr?.message);
            }
        }
        // Evaluate immediate ATS report for UI score meters
        let atsReport = null;
        try {
            atsReport = evaluateResumeAts(parsed);
        }
        catch {
            // Non-fatal if scoring fails
        }
        setResume(parsed);
        const updatedProfile = syncResumeToProfile(parsed, req);
        res.json({
            success: true,
            data: parsed,
            resume: parsed,
            user: updatedProfile,
            atsReport,
            cloudinaryUrl,
            cloudinaryPublicId,
        });
    }
    catch (err) {
        res.status(500).json({
            success: false,
            error: err.message || 'Failed to parse resume',
        });
    }
});

// ── Cloudinary: Upload resume file directly (multipart or base64) ──────────
// POST /api/resume/upload
// Uploads a resume to Cloudinary and returns the secure URL without parsing.
resumeRouter.post('/upload', parseRateLimiter, async (req, res) => {
    try {
        const { fileData, fileName, mimeType } = req.body;
        if (!fileData) {
            return res.status(400).json({ success: false, error: 'fileData (base64) is required' });
        }
        if (!process.env.CLOUDINARY_API_SECRET || process.env.CLOUDINARY_API_SECRET === 'YOUR_API_SECRET_HERE') {
            return res.status(503).json({ success: false, error: 'Cloudinary is not configured (API secret missing).' });
        }
        const cleanB64 = (raw) => (raw || '').replace(/^data:[^;]+;base64,/, '');
        const buf = Buffer.from(cleanB64(fileData), 'base64');
        const authHeader = req.headers.authorization;
        let userId = 'anonymous';
        if (authHeader) {
            const { getSessionUser } = await import('../security/auth.js');
            const token = authHeader.replace(/^Bearer\s+/i, '').trim();
            userId = getSessionUser(token)?.id || 'anonymous';
        }
        const result = await uploadResumeToCloudinary(buf, fileName || 'resume.pdf', mimeType || '', userId);
        res.json({ success: true, url: result.url, publicId: result.publicId });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message || 'Cloudinary upload failed' });
    }
});

// ── Strict Template Resume Exporters (Exact Specs: Latin Modern Roman, US Letter) ──
// POST /api/resume/export/docx
resumeRouter.post('/export/docx', async (req, res) => {
    try {
        const resume = req.body?.resume || (req.body && Object.keys(req.body).length > 0 ? req.body : null) || getSavedResume(req);
        if (!resume) {
            return res.status(400).json({ success: false, error: 'Resume data required for export' });
        }
        const buffer = await generateStrictDocx(resume);
        const candidateName = (resume.fullName || resume.name || 'Candidate').replace(/[^a-zA-Z0-9_-]/g, '_');
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
        res.setHeader('Content-Disposition', `attachment; filename="${candidateName}_Resume.docx"`);
        return res.send(buffer);
    } catch (err) {
        console.error('[Export DOCX Error]:', err);
        return res.status(500).json({ success: false, error: err.message || 'Failed to generate DOCX resume' });
    }
});

// POST /api/resume/export/pdf
resumeRouter.post('/export/pdf', async (req, res) => {
    try {
        const resume = req.body?.resume || (req.body && Object.keys(req.body).length > 0 ? req.body : null) || getSavedResume(req);
        if (!resume) {
            return res.status(400).json({ success: false, error: 'Resume data required for export' });
        }
        const buffer = await generateStrictPdf(resume);
        const candidateName = (resume.fullName || resume.name || 'Candidate').replace(/[^a-zA-Z0-9_-]/g, '_');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="${candidateName}_Resume.pdf"`);
        return res.send(buffer);
    } catch (err) {
        console.error('[Export PDF Error]:', err);
        return res.status(500).json({ success: false, error: err.message || 'Failed to generate PDF resume' });
    }
});

