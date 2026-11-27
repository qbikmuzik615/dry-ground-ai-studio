import { NextFunction, Request, Response } from 'express';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { ensureSeeded, getOrCreateUser } from '../db/seed.ts';
import type { UserRole } from '../utils/recoveryLogic.ts';

export type DbUser = typeof users.$inferSelect;

export interface AuthRequest extends Request {
  dbUser?: DbUser;
  authMode?: 'firebase' | 'demo';
}

const DEMO_UID_BY_ROLE: Record<UserRole, string> = {
  resident: 'demo-resident',
  manager: 'demo-manager',
  admin: 'demo-admin',
  finance: 'demo-finance',
};

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await ensureSeeded();

    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice('Bearer '.length).trim();
      const decoded = await adminAuth.verifyIdToken(token);
      const email = decoded.email || `${decoded.uid}@dryground.local`;
      const dbUser = await getOrCreateUser(
        decoded.uid,
        email,
        decoded.name,
        decoded.picture
      );
      req.dbUser = dbUser;
      req.authMode = 'firebase';
      return next();
    }

    const demoRoleHeader = String(req.headers['x-demo-role'] || '').toLowerCase() as UserRole;
    if (demoRoleHeader && demoRoleHeader in DEMO_UID_BY_ROLE) {
      const targetUid = DEMO_UID_BY_ROLE[demoRoleHeader];
      const rows = await db.select().from(users).where(eq(users.uid, targetUid)).limit(1);
      if (rows.length > 0) {
        req.dbUser = rows[0];
        req.authMode = 'demo';
        return next();
      }
    }

    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  } catch (error) {
    console.error('Auth verification error:', error);
    return res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
};

export function requireRoles(...allowed: UserRole[]) {
  return (req: AuthRequest, res: Response, next: NextFunction) => {
    const role = req.dbUser?.role as UserRole | undefined;
    if (!role || !allowed.includes(role)) {
      return res.status(403).json({ error: 'You do not have permission for this action.' });
    }
    return next();
  };
}
