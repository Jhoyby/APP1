import { Injectable, UnauthorizedException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { DatabaseService, UserRow, isoNow, uid } from '../database/database.service';
import { hashPassword, passwordIsStrong, safeEqualText, signJwt, verifyJwt, verifyPassword } from '../common/crypto';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret-changez-moi-avant-production-0123456789';
const MEMBER_TTL = 60 * 60 * 12;
const TEMP_TTL = 60 * 15;
const ADMIN_TTL = 60 * 60 * 8;
const ADMIN_INACTIVITY_MS = 30 * 60 * 1000;

/** Le mot de passe de l'admin est vérifié contre la base, avec repli sur ADMIN_MASTER_PASSWORD (.env). */
function passwordMatchesAdmin(hash: string, password: string, isEnvUsername: boolean): boolean {
  if (verifyPassword(hash, password)) return true;
  const envPassword = process.env.ADMIN_MASTER_PASSWORD;
  return isEnvUsername && !!envPassword && safeEqualText(password, envPassword);
}

@Injectable()
export class AuthService {
  constructor(private readonly db: DatabaseService) {}

  private checkLock(key: string): void {
    const attempt = this.db.one<{ locked_until: string | null }>('SELECT locked_until FROM AuthAttempts WHERE key = ?', key);
    if (attempt?.locked_until && Date.parse(attempt.locked_until) > Date.now()) {
      const minutes = Math.ceil((Date.parse(attempt.locked_until) - Date.now()) / 60000);
      throw new ForbiddenException(`Trop de tentatives échouées. Réessayez dans ${minutes} minute(s).`);
    }
  }

  private fail(key: string, max: number, lockMinutes: number): void {
    const attempt = this.db.one<{ failures: number }>('SELECT failures FROM AuthAttempts WHERE key = ?', key);
    const failures = (attempt?.failures || 0) + 1;
    const lockedUntil = failures >= max ? new Date(Date.now() + lockMinutes * 60000).toISOString() : null;
    this.db.run(
      `INSERT INTO AuthAttempts (key, failures, locked_until, updated_at) VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET failures = excluded.failures, locked_until = excluded.locked_until, updated_at = excluded.updated_at`,
      key,
      failures,
      lockedUntil,
      isoNow(),
    );
  }

  private clear(key: string): void {
    this.db.run('DELETE FROM AuthAttempts WHERE key = ?', key);
  }

  private publicUser(user: UserRow) {
    return {
      id: user.id,
      memberCode: user.member_code,
      fullName: user.full_name,
      phoneNumber: user.phone_number,
      role: user.role,
      monthlyCommitment: user.monthly_commitment_cents / 100,
      socialFund: user.social_fund_cents / 100,
      mustChangePassword: !!user.must_change_password,
    };
  }

  /**
   * Connexion membre : nom (attribué par l'administrateur) + mot de passe.
   * `identifier` est le nom complet du membre (insensible à la casse). Pour
   * compatibilité, le numéro de téléphone et le code membre restent acceptés.
   */
  loginMember(identifier: string, password: string, deviceKey = 'unknown'): { token: string; member: ReturnType<AuthService['publicUser']>; requiresPasswordChange: boolean } {
    const term = identifier.trim();
    const key = `member:${term.toLowerCase()}:${deviceKey}`;
    this.checkLock(key);
    const matches = this.db.all<UserRow>(
      "SELECT * FROM Users WHERE role = 'MEMBER' AND (LOWER(TRIM(full_name)) = LOWER(?) OR LOWER(TRIM(member_code)) = LOWER(?) OR TRIM(phone_number) = ?)",
      [term, term, term],
    );
    if (matches.length > 1) {
      throw new UnauthorizedException('Plusieurs membres portent ce nom. Contactez l’administrateur.');
    }
    const user = matches[0];
    if (!user || !user.is_active || !verifyPassword(user.password_hash, password)) {
      this.fail(key, 5, 15);
      throw new UnauthorizedException('Nom ou mot de passe incorrect.');
    }
    this.clear(key);
    const requiresPasswordChange = !!user.must_change_password;
    const token = signJwt(
      { sub: user.id, role: 'MEMBER', typ: requiresPasswordChange ? 'temp' : 'access', ver: user.token_version },
      JWT_SECRET,
      requiresPasswordChange ? TEMP_TTL : MEMBER_TTL,
    );
    return { token, member: this.publicUser(user), requiresPasswordChange };
  }

  changePassword(userId: string, currentPassword: string, newPassword: string): { token: string } {
    const isPin = /^\d{4}$/.test(newPassword);
    if (!isPin && !passwordIsStrong(newPassword)) {
      throw new BadRequestException('Le mot de passe doit comporter 10 caractères minimum (majuscule, minuscule, chiffre, symbole) ou être un code PIN de 4 chiffres.');
    }
    const user = this.db.one<UserRow>('SELECT * FROM Users WHERE id = ?', userId);
    if (!user || !verifyPassword(user.password_hash, currentPassword)) {
      throw new UnauthorizedException('Mot de passe actuel incorrect.');
    }
    const version = user.token_version + 1;
    this.db.run(
      'UPDATE Users SET password_hash = ?, must_change_password = 0, token_version = ? WHERE id = ?',
      [hashPassword(newPassword), version, userId],
    );
    return { token: signJwt({ sub: userId, role: 'MEMBER', typ: 'access', ver: version }, JWT_SECRET, MEMBER_TTL) };
  }

  adminLogin(username: string, password: string): { token: string; admin: { id: string; fullName: string } } {
    // Tentatives illimitées : aucun verrouillage après échecs.
    const admin = this.db.one<UserRow>("SELECT * FROM Users WHERE role = 'SUPER_ADMIN' AND is_active = 1");
    const expectedUsername = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
    const provided = username.trim().toLowerCase();
    const validUsername =
      !!admin &&
      (provided === expectedUsername ||
        provided === admin.full_name.trim().toLowerCase() ||
        provided === admin.member_code.trim().toLowerCase());
    if (!admin || !validUsername || !passwordMatchesAdmin(admin.password_hash, password, provided === expectedUsername)) {
      throw new UnauthorizedException('Nom d’administrateur ou mot de passe incorrect.');
    }
    this.db.run('UPDATE Users SET last_admin_seen_at = ? WHERE id = ?', [isoNow(), admin.id]);
    return {
      token: signJwt({ sub: admin.id, role: 'SUPER_ADMIN', typ: 'admin', ver: admin.token_version }, JWT_SECRET, ADMIN_TTL),
      admin: { id: admin.id, fullName: admin.full_name },
    };
  }

  verifyMemberToken(token: string): { userId: string; temp: boolean } {
    const payload = verifyJwt(token, JWT_SECRET);
    if (!payload || payload.role !== 'MEMBER' || (payload.typ !== 'access' && payload.typ !== 'temp')) {
      throw new UnauthorizedException('Session invalide.');
    }
    const user = this.db.one<UserRow>('SELECT * FROM Users WHERE id = ? AND is_active = 1', payload.sub);
    if (!user || user.token_version !== payload.ver) throw new UnauthorizedException('Session expirée.');
    return { userId: user.id, temp: payload.typ === 'temp' };
  }

  verifyAdminToken(token: string): { adminId: string } {
    const payload = verifyJwt(token, JWT_SECRET);
    if (!payload || payload.role !== 'SUPER_ADMIN' || payload.typ !== 'admin') {
      throw new UnauthorizedException('Session administrateur invalide.');
    }
    const admin = this.db.one<UserRow>('SELECT * FROM Users WHERE id = ? AND role = ? AND is_active = 1', [payload.sub, 'SUPER_ADMIN']);
    if (!admin || admin.token_version !== payload.ver) throw new UnauthorizedException('Session administrateur expirée.');
    const lastSeen = admin.last_admin_seen_at ? Date.parse(admin.last_admin_seen_at) : 0;
    if (!lastSeen || Date.now() - lastSeen > ADMIN_INACTIVITY_MS) {
      throw new UnauthorizedException('Déconnexion automatique après 30 minutes d’inactivité.');
    }
    this.db.run('UPDATE Users SET last_admin_seen_at = ? WHERE id = ?', [isoNow(), admin.id]);
    return { adminId: admin.id };
  }

  findUser(userId: string): UserRow {
    const user = this.db.one<UserRow>('SELECT * FROM Users WHERE id = ?', userId);
    if (!user) throw new UnauthorizedException('Utilisateur introuvable.');
    return user;
  }
}
