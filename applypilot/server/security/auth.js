import { Router } from 'express';
import crypto from 'node:crypto';
import { getDb } from '../store/db.js';
import { supabase } from '../store/supabase.js';
/**
 * Initialize SQLite tables for robust, persistent authentication
 */
/** Handle for the recurring auth-data pruning timer (idempotent guard). */
let _pruneInterval = null;
export function initAuthTables() {
    const db = getDb();
    db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      role_title TEXT NOT NULL DEFAULT 'Software Engineer',
      tier TEXT NOT NULL DEFAULT 'free',
      role TEXT NOT NULL DEFAULT 'candidate',
      avatar TEXT,
      profile_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      last_login TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      ip TEXT,
      user_agent TEXT,
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);
    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token);
  `);
    // Ensure role column exists if upgrading an existing db
    try {
        db.exec(`ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'candidate'`);
    }
    catch { }
    // Seed verified administrator and demo accounts if not already present
    seedAdminAccount();
    seedDemoAccounts();
    // Prune any already expired sessions or password resets (one-shot at startup)
    pruneExpiredAuthData();
    // Schedule recurring pruning every 30 minutes so rows don't accumulate between restarts.
    // .unref() prevents this timer from keeping the process alive when everything else is done.
    if (!_pruneInterval) {
        _pruneInterval = setInterval(pruneExpiredAuthData, 30 * 60 * 1000);
        _pruneInterval.unref();
    }
}
/**
 * Clean up expired sessions and consumed/expired password resets
 */
export function pruneExpiredAuthData() {
    try {
        const db = getDb();
        const resSessions = db.prepare("DELETE FROM sessions WHERE expires_at < datetime('now')").run();
        const resResets = db.prepare("DELETE FROM password_resets WHERE expires_at < datetime('now') OR used = 1").run();
        return {
            prunedSessions: resSessions.changes,
            prunedResets: resResets.changes
        };
    }
    catch (err) {
        return { prunedSessions: 0, prunedResets: 0 };
    }
}
/**
 * Hash password with PBKDF2/scrypt and random salt
 */
export function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return { hash, salt };
}
/**
 * Constant-time password verification to prevent timing attacks
 */
export function verifyPassword(password, hash, salt) {
    try {
        const candidate = crypto.scryptSync(password, salt, 64);
        const expected = Buffer.from(hash, 'hex');
        if (candidate.length !== expected.length)
            return false;
        return crypto.timingSafeEqual(candidate, expected);
    }
    catch {
        return false;
    }
}
/**
 * Generate cryptographically secure session token (256-bit)
 */
export function generateSessionToken() {
    return crypto.randomBytes(32).toString('hex');
}
/**
 * Build default UserProfile structure
 */
function createDefaultProfile(id, name, email, roleTitle, avatar, role = 'candidate', isDemo = false) {
    return {
        id,
        name,
        email,
        role,
          avatar: avatar || '',
        roleTitle: roleTitle || 'Software Engineer',
        bio: '',
        phone: '',
        location: '',
        linkedin: '',
        github: '',
        portfolio: '',
        twitter: '',
          tier: 'free',
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
        preferences: {
            targetRoles: roleTitle ? [roleTitle] : ['Software Engineer'],
            targetLocations: ['Remote'],
            remotePreference: 'any',
            minSalary: 0,
            currency: 'USD',
            graduationBatch: '',
            noticePeriod: 'Immediate',
            visaSponsorship: false,
        },
        automation: {
            dailyApplyLimit: 50,
            minFitScoreThreshold: 75,
            autoTailorResume: true,
            autoGenerateCoverLetter: true,
            companyBlacklist: [],
            priorityKeywords: [],
        },
        notifications: {
            sseDesktopAlerts: true,
            emailDigest: 'realtime',
            soundEnabled: true,
            webhookUrl: '',
        },
        security: {
            twoFactorEnabled: false,
            loginCount: 1,
        },
    };
}
/**
 * Seed a local development administrator, or an explicitly configured production administrator.
 */
export function seedAdminAccount() {
    try {
        const db = getDb();
        const production = process.env.NODE_ENV === 'production';
        const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || (production ? '' : 'nikhil900285@gmail.com');
        const adminPass = process.env.ADMIN_PASSWORD || (production ? '' : 'nikhil123');
        if (!adminEmail || !adminPass) return;
        const existing = db.prepare('SELECT id, role FROM users WHERE email = ?').get(adminEmail.toLowerCase());
        const { hash, salt } = hashPassword(adminPass);
        if (!existing) {
            const adminId = `usr_admin_${crypto.createHash('sha256').update(adminEmail).digest('hex').slice(0, 12)}`;
            const adminName = production ? 'Administrator' : 'Nikhil Singh';
            const profile = createDefaultProfile(adminId, adminName, adminEmail, 'Administrator', null, 'admin', false);
            db.prepare(`
                INSERT INTO users (id, name, email, password_hash, salt, role_title, tier, role, avatar, profile_json, created_at, last_login)
                VALUES (?, ?, ?, ?, ?, ?, 'free', 'admin', ?, ?, datetime('now'), datetime('now'))
            `).run(adminId, adminName, adminEmail, hash, salt, 'Administrator', null, JSON.stringify(profile));
        } else if (existing.role !== 'admin') {
            db.prepare(`UPDATE users SET role = 'admin' WHERE email = ?`).run(adminEmail);
        }
    } catch (e) {
        console.warn('[AUTH] seedAdminAccount error:', e?.message);
    }
}
/**
 * Seed verified demo users for immediate and seamless zero-friction testing
 */
function seedDemoAccounts() {
    // Guard against seeding demo accounts in production unless explicitly opted in
    if (process.env.NODE_ENV === 'production' && process.env.ENABLE_DEMO_ACCOUNTS !== 'true') {
        return;
    }
    const db = getDb();
    const demoUsers = [
        {
            id: 'usr_nikhil_singh',
            name: 'Nikhil Singh',
            email: 'nikhil900285@gmail.com',
            password: 'nikhil123',
            roleTitle: 'Senior Full Stack Engineer',
            avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
        },
        {
            id: 'usr_demo_swe',
            name: 'Nikhil Singh',
            email: 'demo@applypilot.io',
            password: 'DemoPass123!',
            roleTitle: 'Senior Full Stack Engineer',
            avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80',
        },
        {
            id: 'usr_demo_ml',
            name: 'Priya Sharma',
            email: 'priya.sharma@aiml.io',
            password: 'DemoPass123!',
            roleTitle: 'Machine Learning Engineer / 2027 Batch',
            avatar: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80',
        },
        {
            id: 'usr_demo_pm',
            name: 'Jordan Miller',
            email: 'jordan.m@productscale.com',
            password: 'DemoPass123!',
            roleTitle: 'Technical Product Manager',
            avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
        },
    ];
    for (const demo of demoUsers) {
        const existing = db
            .prepare('SELECT id FROM users WHERE email = ?')
            .get(demo.email.toLowerCase());
        const role = demo.id === 'usr_nikhil_singh' ? 'admin' : 'candidate';
        if (!existing) {
            const { hash, salt } = hashPassword(demo.password);
            const profile = createDefaultProfile(demo.id, demo.name, demo.email, demo.roleTitle, demo.avatar, role, true);
            db.prepare(`
        INSERT INTO users (id, name, email, password_hash, salt, role_title, tier, role, avatar, profile_json, created_at, last_login)
        VALUES (?, ?, ?, ?, ?, ?, 'free', ?, ?, ?, datetime('now'), datetime('now'))
      `).run(demo.id, demo.name, demo.email.toLowerCase(), hash, salt, demo.roleTitle, role, demo.avatar, JSON.stringify(profile));
        }
        else {
            // Ensure admin users have role = 'admin'
            if (role === 'admin') {
                try {
                    db.prepare(`UPDATE users SET role = 'admin' WHERE email = ?`).run(demo.email.toLowerCase());
                }
                catch { }
            }
        }
    }
}
/**
 * Verify session from Authorization header
 */
export function getSessionUser(token) {
    if (!token)
        return null;
    const cleanToken = token.replace(/^Bearer\s+/i, '').trim();
    if (!cleanToken)
        return null;
    const db = getDb();
    const session = db
        .prepare(`
    SELECT s.token, s.user_id, s.expires_at, u.profile_json, u.email, u.name, u.role, u.role_title, u.avatar
    FROM sessions s
    JOIN users u ON s.user_id = u.id
    WHERE s.token = ? AND datetime(s.expires_at) > datetime('now')
  `)
        .get(cleanToken);
    if (!session)
        return null;
    try {
        const profile = JSON.parse(session.profile_json);
        profile.role = session.role || 'candidate';
        if (session.avatar) profile.avatar = session.avatar;
        return profile;
    }
    catch {
        return null;
    }
}
/**
 * Express middleware to enforce authentication
 */
export function requireAuth(req, res, next) {
    const authHeader = req.headers.authorization;
    const token = authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : '';
    if (!token) {
        return res.status(401).json({ error: 'Authentication required. Please log in or register.' });
    }
    const user = getSessionUser(token);
    if (!user) {
        return res.status(401).json({ error: 'Session invalid or expired. Please sign in again.' });
    }
    req.user = user;
    req.sessionToken = token;
    next();
}
/**
 * Express middleware to enforce Admin authorization (RBAC)
 */
export function requireAdmin(req, res, next) {
    const authHeader = req.headers.authorization;
    const token = authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : req.query?.token;
    let user = req.user;
    if (!user && token) {
        user = getSessionUser(token);
        if (user) {
            req.user = user;
            req.sessionToken = token;
        }
    }
    // If user is authenticated as an admin
    if (user && user.role === 'admin') {
        return next();
    }
    // If user is authenticated as a candidate without admin role
    if (user && user.role !== 'admin') {
        return res.status(403).json({ success: false, error: 'Forbidden: Administrator privileges required.' });
    }
    return res.status(401).json({ success: false, error: 'Authentication required. Please sign in with an administrator account.' });
}
/**
 * Express Auth Router
 */
import rateLimit from 'express-rate-limit';
export const authActionLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: { success: false, error: 'Too many authentication attempts. Please try again after 15 minutes.' },
});
export const authRouter = Router();
// Ensure tables exist on boot (graceful fallback if DB is initializing)
try {
    initAuthTables();
} catch (err) {
    console.warn('[AUTH] Auth tables initialization deferred:', err?.message);
}
// POST /api/auth/register
authRouter.post('/register', authActionLimiter, (req, res) => {
    try {
        const { name, email, password, roleTitle } = req.body || {};
        const cleanName = typeof name === 'string' ? name.trim() : '';
        const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
        const cleanRole = (typeof roleTitle === 'string' ? roleTitle.trim() : '') || 'Software Engineer';
        if (!cleanName || cleanName.length < 2) {
            return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        }
        if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({ error: 'Please provide a valid email address.' });
        }
        if (!password || typeof password !== 'string' || password.length < 6) {
            return res.status(400).json({ error: 'Password must be at least 6 characters.' });
        }
        if (password.length > 4096) {
            return res.status(400).json({ error: 'Password exceeds maximum allowed length.' });
        }
        const db = getDb();
        const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
        if (existing) {
            return res
                .status(409)
                .json({ error: 'An account with this email address already exists. Please sign in.' });
        }
        const userId = `usr_${crypto.randomBytes(8).toString('hex')}`;
        const { hash, salt } = hashPassword(password);
        const profile = createDefaultProfile(userId, cleanName, cleanEmail, cleanRole);
        db.prepare(`
      INSERT INTO users (id, name, email, password_hash, salt, role_title, tier, avatar, profile_json, created_at, last_login)
      VALUES (?, ?, ?, ?, ?, ?, 'pro', ?, ?, datetime('now'), datetime('now'))
    `).run(userId, cleanName, cleanEmail, hash, salt, cleanRole, profile.avatar, JSON.stringify(profile));
        // Create session (7 days validity)
        const token = generateSessionToken();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        const ip = req.ip || req.socket.remoteAddress || '';
        const userAgent = req.headers['user-agent'] || '';
        db.prepare(`
      INSERT INTO sessions (token, user_id, expires_at, ip, user_agent)
      VALUES (?, ?, ?, ?, ?)
    `).run(token, userId, expiresAt, ip, userAgent);
        // Initialize candidate_profiles record for seamless resume and tailoring operations
        try {
            db.prepare(`
        INSERT OR IGNORE INTO candidate_profiles (id, profile_json, raw_text, target_role, created_at, updated_at)
        VALUES (?, ?, '', ?, datetime('now'), datetime('now'))
      `).run(userId, JSON.stringify(profile), cleanRole);
        }
        catch { }

        if (supabase.isConfigured()) {
            supabase.from('users').upsert({
                id: userId,
                name: cleanName,
                email: cleanEmail,
                password_hash: hash,
                salt: salt,
                role_title: cleanRole,
                tier: 'free',
                role: 'candidate',
                avatar: profile.avatar || null,
                profile_json: JSON.stringify(profile),
                created_at: new Date().toISOString(),
                last_login: new Date().toISOString()
            }).catch(e => console.warn('[Supabase User Sync]:', e.message));

            supabase.from('candidate_profiles').upsert({
                id: userId,
                raw_text: '',
                profile_json: JSON.stringify(profile),
                target_role: cleanRole,
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString()
            }).catch(e => console.warn('[Supabase Profile Sync]:', e.message));
        }

        return res.status(201).json({
            success: true,
            token,
            user: profile,
        });
    }
    catch (err) {
        console.error('Registration error:', err);
        return res.status(500).json({ error: 'Failed to create user account. Please try again.' });
    }
});
// POST /api/auth/login
authRouter.post('/login', authActionLimiter, (req, res) => {
    try {
        const { email, password } = req.body || {};
        const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
        if (!cleanEmail || !password || typeof password !== 'string') {
            return res.status(400).json({ error: 'Email and password are required.' });
        }
        if (password.length > 4096) {
            return res.status(401).json({ error: 'Invalid email or password. Please check your credentials.' });
        }
        const db = getDb();
        const row = db
            .prepare(`
      SELECT id, name, email, password_hash, salt, profile_json
      FROM users
      WHERE email = ?
    `)
            .get(cleanEmail);
        if (!row) {
            return res
                .status(401)
                .json({ error: 'Invalid email or password. Please check your credentials.' });
        }
        const isValid = verifyPassword(password, row.password_hash, row.salt);
        if (!isValid) {
            return res
                .status(401)
                .json({ error: 'Invalid email or password. Please check your credentials.' });
        }
        // Update last login and login count
        let profile = JSON.parse(row.profile_json);
        profile.lastLogin = new Date().toISOString();
        profile.security = {
            ...(profile.security || {}),
            loginCount: ((profile.security && profile.security.loginCount) || 0) + 1,
        };
        db.prepare(`
      UPDATE users
      SET last_login = datetime('now'), profile_json = ?
      WHERE id = ?
    `).run(JSON.stringify(profile), row.id);
        // Issue new session token
        const token = generateSessionToken();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        const ip = req.ip || req.socket.remoteAddress || '';
        const userAgent = req.headers['user-agent'] || '';
        db.prepare(`
      INSERT INTO sessions (token, user_id, expires_at, ip, user_agent)
      VALUES (?, ?, ?, ?, ?)
    `).run(token, row.id, expiresAt, ip, userAgent);
        return res.json({
            success: true,
            token,
            user: profile,
        });
    }
    catch (err) {
        console.error('Login error:', err);
        return res.status(500).json({ error: 'Authentication service encountered an error.' });
    }
});
// GET /api/auth/me
authRouter.get('/me', (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : '';
    if (!token) {
        return res.status(401).json({ error: 'Unauthenticated' });
    }
    const user = getSessionUser(token);
    if (!user) {
        return res.status(401).json({ error: 'Session expired or invalid' });
    }
    return res.json({ success: true, user });
});
// POST /api/auth/logout
authRouter.post('/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader ? authHeader.replace(/^Bearer\s+/i, '').trim() : '';
    if (token) {
        try {
            const db = getDb();
            db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
        }
        catch { }
    }
    return res.json({ success: true });
});
authRouter.post('/change-password', requireAuth, authActionLimiter, (req, res) => {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 4096) {
        return res.status(400).json({ success: false, error: 'Current password and a new password of at least 8 characters are required.' });
    }
    const db = getDb();
    const account = db.prepare('SELECT password_hash, salt FROM users WHERE id = ?').get(req.user.id);
    if (!account || !verifyPassword(currentPassword, account.password_hash, account.salt)) {
        return res.status(400).json({ success: false, error: 'Current password is incorrect.' });
    }
    const { hash, salt } = hashPassword(newPassword);
    db.prepare('UPDATE users SET password_hash = ?, salt = ? WHERE id = ?').run(hash, salt, req.user.id);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(req.user.id, req.sessionToken);
    return res.json({ success: true, message: 'Password updated. Other signed-in sessions were revoked.' });
});
// POST /api/auth/update-profile
authRouter.post('/update-profile', requireAuth, (req, res) => {
    try {
        const currentUser = req.user;
        const { id: _id, email: _email, role: _role, password: _pw, password_hash: _pwh, created_at: _ca, isAdmin: _adm, ...safeUpdates } = req.body || {};
        const effectiveRole = safeUpdates.roleTitle || safeUpdates.targetRole || currentUser.roleTitle || currentUser.targetRole || 'Software Engineer';
        const merged = {
            ...currentUser,
            ...safeUpdates,
            id: currentUser.id,
            email: currentUser.email,
            role: currentUser.role || 'candidate',
            roleTitle: effectiveRole,
            targetRole: effectiveRole,
            preferences: {
                ...(currentUser.preferences || {}),
                ...(safeUpdates.preferences || {}),
            },
            automation: {
                ...(currentUser.automation || {}),
                ...(safeUpdates.automation || {}),
            },
            notifications: {
                ...(currentUser.notifications || {}),
                ...(safeUpdates.notifications || {}),
            },
            security: {
                ...(currentUser.security || {}),
                ...(safeUpdates.security || {}),
            },
        };
        const db = getDb();
        db.prepare(`
      UPDATE users
      SET name = ?, role_title = ?, avatar = COALESCE(?, avatar), profile_json = ?
      WHERE id = ?
    `).run(merged.name, effectiveRole, merged.avatar || null, JSON.stringify(merged), currentUser.id);
        // Synchronize to candidate_profiles table
        try {
            const existingCandidate = db.prepare('SELECT id FROM candidate_profiles WHERE id = ?').get(currentUser.id);
            if (existingCandidate) {
                db.prepare(`
          UPDATE candidate_profiles
          SET profile_json = ?, target_role = COALESCE(?, target_role), updated_at = datetime('now')
          WHERE id = ?
        `).run(JSON.stringify(merged), merged.roleTitle || null, currentUser.id);
            }
            else {
                db.prepare(`
          INSERT INTO candidate_profiles (id, profile_json, raw_text, target_role, created_at, updated_at)
          VALUES (?, ?, '', ?, datetime('now'), datetime('now'))
        `).run(currentUser.id, JSON.stringify(merged), merged.roleTitle || 'Software Engineer');
            }

            // Sync to cloud PostgreSQL (Supabase) if configured
            if (supabase.isConfigured()) {
                supabase.from('users').upsert({
                    id: currentUser.id,
                    name: merged.name,
                    role_title: effectiveRole,
                    avatar: merged.avatar || null,
                    profile_json: JSON.stringify(merged),
                    last_login: new Date().toISOString()
                }).catch(e => console.warn('[Supabase Profile Update Sync]:', e.message));

                supabase.from('candidate_profiles').upsert({
                    id: currentUser.id,
                    target_role: effectiveRole,
                    profile_json: JSON.stringify(merged),
                    updated_at: new Date().toISOString()
                }).catch(e => console.warn('[Supabase Candidate Update Sync]:', e.message));
            }
        }
        catch { }
        return res.json({ success: true, user: merged });
    }
    catch (err) {
        console.error('Profile update error:', err);
        return res.status(500).json({ error: 'Failed to update profile.' });
    }
});
// POST /api/auth/forgot-password (Generate reset token with enumeration protection)
authRouter.post('/forgot-password', authActionLimiter, (req, res) => {
    try {
        if (process.env.NODE_ENV === 'production') {
            return res.status(503).json({ success: false, error: 'Password reset email delivery is not configured.' });
        }
        const { email } = req.body || {};
        if (!email || typeof email !== 'string') {
            return res.status(400).json({ error: 'Please provide a valid email address.' });
        }
        const cleanEmail = email.trim().toLowerCase();
        const db = getDb();
        const user = db.prepare('SELECT id, name FROM users WHERE email = ?').get(cleanEmail);
        let developmentToken;
        if (user) {
            const resetId = `rst_${crypto.randomBytes(8).toString('hex')}`;
            const token = crypto.randomBytes(32).toString('hex');
            const expiresAt = new Date(Date.now() + 60 * 60 * 1000).toISOString(); // 1 hour
            db.prepare(`
        INSERT INTO password_resets (id, user_id, token, expires_at)
        VALUES (?, ?, ?, ?)
      `).run(resetId, user.id, token, expiresAt);
            developmentToken = token;
        }
        // Always return uniform message to prevent user enumeration
        return res.json({
            success: true,
            message: 'If an account exists for this email address, password reset instructions have been sent.',
            ...(developmentToken ? { developmentToken } : {}),
        });
    }
    catch (err) {
        console.error('Forgot password error:', err);
        return res.status(500).json({ error: 'Failed to process password reset request.' });
    }
});
// POST /api/auth/reset-password (Validate token and set new password)
authRouter.post('/reset-password', authActionLimiter, (req, res) => {
    try {
        const { token, newPassword } = req.body || {};
        if (!token || typeof token !== 'string') {
            return res.status(400).json({ error: 'Password reset token is required.' });
        }
        if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 4096) {
            return res.status(400).json({ error: 'New password must be between 8 and 4096 characters.' });
        }
        const db = getDb();
        const record = db.prepare(`
      SELECT id, user_id, expires_at, used
      FROM password_resets
      WHERE token = ? AND used = 0 AND datetime(expires_at) > datetime('now')
    `).get(token);
        if (!record) {
            return res.status(400).json({ error: 'Password reset link is invalid or has expired.' });
        }
        const { hash, salt } = hashPassword(newPassword);
        // Update password hash and salt
        db.prepare(`
      UPDATE users
      SET password_hash = ?, salt = ?
      WHERE id = ?
    `).run(hash, salt, record.user_id);
        // Mark token as used
        db.prepare('UPDATE password_resets SET used = 1 WHERE id = ?').run(record.id);
        // Invalidate all active sessions for security (Session Revocation)
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(record.user_id);
        return res.json({
            success: true,
            message: 'Password has been successfully updated. Please sign in with your new password.',
        });
    }
    catch (err) {
        console.error('Reset password error:', err);
        return res.status(500).json({ error: 'Failed to reset password. Please try again.' });
    }
});
// GET /api/auth/google/config
authRouter.get('/google/config', (_req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
    res.json({
        clientId,
        enabled: Boolean(clientId),
        configured: Boolean(clientId),
    });
});
// POST /api/auth/google (Google Login and Register)
authRouter.post('/google', authActionLimiter, async (req, res) => {
    try {
        const { credential } = req.body || {};
        // Google ID Token credential is required from Google Identity Services
        if (!credential || typeof credential !== 'string') {
            return res.status(400).json({ error: 'Valid Google credential (ID token) is required.' });
        }
        // Enforce server-side configuration of GOOGLE_CLIENT_ID
        const expectedClientId = process.env.GOOGLE_CLIENT_ID?.trim();
        if (!expectedClientId) {
            return res.status(503).json({ error: 'Google authentication is not configured on this server.' });
        }
        // Verify cryptographic ID token directly with Google OAuth2 API
        let googleEmail = '';
        let googleName = '';
        let googleAvatar = '';
        let googleSub = '';
        try {
            const verifyRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
            if (!verifyRes.ok) {
                return res.status(401).json({ error: 'Invalid or expired Google credential.' });
            }
            const verified = await verifyRes.json();
            if (!verified.email || !verified.email_verified) {
                return res.status(401).json({ error: 'Google account email must be verified.' });
            }
            // Enforce audience match strictly against configured client ID
            if (verified.aud !== expectedClientId) {
                return res.status(401).json({ error: 'Google ID token audience mismatch.' });
            }
            googleEmail = verified.email;
            googleName = verified.name || verified.given_name || 'Google User';
            googleAvatar = verified.picture || '';
            googleSub = verified.sub || '';
        }
        catch (verifyErr) {
            console.error('Google token verification error:', verifyErr);
            return res.status(503).json({ error: 'Unable to reach Google verification service. Please try again.' });
        }
        if (!googleEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(googleEmail)) {
            return res.status(400).json({ error: 'Valid Google account email is required.' });
        }
        const cleanEmail = googleEmail.trim().toLowerCase();
        const cleanName = (googleName || cleanEmail.split('@')[0] || 'Google User').trim();
        const cleanAvatar = googleAvatar || '';
        const db = getDb();
        const existing = db
            .prepare(`
      SELECT id, name, email, role_title, tier, avatar, profile_json
      FROM users
      WHERE email = ?
    `)
            .get(cleanEmail);
        let userProfile;
        let isNewUser = false;
        let userId;
        if (existing) {
            // Existing user: log in with Google
            userProfile = JSON.parse(existing.profile_json);
            userProfile.lastLogin = new Date().toISOString();
            if (!userProfile.avatar && cleanAvatar) {
                userProfile.avatar = cleanAvatar;
            }
            const wasGoogleLinked = Boolean(userProfile.security?.googleLinked);
            userProfile.security = {
                ...(userProfile.security || {}),
                loginCount: ((userProfile.security && userProfile.security.loginCount) || 0) + 1,
                googleLinked: true,
            };
            // Prevent pre-account takeover: if account was not previously Google-linked, revoke existing sessions
            if (!wasGoogleLinked) {
                db.prepare('DELETE FROM sessions WHERE user_id = ?').run(existing.id);
            }
            db.prepare(`
        UPDATE users
        SET last_login = datetime('now'), avatar = ?, profile_json = ?
        WHERE id = ?
      `).run(userProfile.avatar, JSON.stringify(userProfile), existing.id);
            userId = existing.id;
        }
        else {
            // New user: register account with Google identity
            isNewUser = true;
            userId = `usr_google_${crypto.randomBytes(8).toString('hex')}`;
            const { hash, salt } = hashPassword(`oauth:google:${googleSub || crypto.randomBytes(16).toString('hex')}`);
            userProfile = createDefaultProfile(userId, cleanName, cleanEmail, 'Software Engineer', cleanAvatar);
            userProfile.security = {
                ...(userProfile.security || {}),
                googleLinked: true,
            };
            db.prepare(`
        INSERT INTO users (id, name, email, password_hash, salt, role_title, tier, avatar, profile_json, created_at, last_login)
        VALUES (?, ?, ?, ?, ?, ?, 'free', ?, ?, datetime('now'), datetime('now'))
      `).run(userId, cleanName, cleanEmail, hash, salt, 'Software Engineer', cleanAvatar, JSON.stringify(userProfile));
        }
        // Issue cryptographic session token
        const token = generateSessionToken();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        const ip = req.ip || req.socket.remoteAddress || '';
        const userAgent = req.headers['user-agent'] || '';
        db.prepare(`
      INSERT INTO sessions (token, user_id, expires_at, ip, user_agent)
      VALUES (?, ?, ?, ?, ?)
    `).run(token, userId, expiresAt, ip, userAgent);
        return res.json({
            success: true,
            token,
            user: userProfile,
            isNewUser,
            provider: 'google',
        });
    }
    catch (err) {
        console.error('Google OAuth error:', err);
        return res
            .status(500)
            .json({ error: 'Google authentication encountered an error. Please try again.' });
    }
});

// ─── LinkedIn OAuth stubs (integration not wired) ───────────────────────────
authRouter.get('/linkedin/url', (_req, res) => {
    res.json({ configured: false, url: null, redirectUri: null, message: 'LinkedIn sign-in is unavailable because the OAuth callback and account sync are not implemented.' });
});

authRouter.post('/linkedin/sync-resume', (_req, res) => {
    res.status(501).json({ success: false, error: 'LinkedIn profile sync is not implemented yet. Export your LinkedIn profile as PDF and upload it via Resume Studio instead.' });
});

authRouter.post('/linkedin/disconnect', requireAuth, (_req, res) => {
    res.json({ success: true, message: 'LinkedIn profile disconnected from this browser.' });
});
