import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { ClaimRow, DatabaseService, isoNow, uid } from '../database/database.service';
import { FinanceService } from '../finance/finance.service';

const UPLOAD_DIR = path.resolve(process.cwd(), process.env.UPLOAD_DIR || './uploads');

@Injectable()
export class ClaimsService {
  constructor(private readonly db: DatabaseService, private readonly finance: FinanceService) {}

  private saveProof(dataUrl: string): string {
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
    if (!match) throw new BadRequestException('La preuve doit être une image PNG, JPEG ou WebP.');
    const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
    if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) throw new BadRequestException('Image trop volumineuse (4 Mo maximum).');
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    const extension = match[1] === 'jpeg' ? 'jpg' : match[1];
    const filename = `${uid()}.${extension}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, filename), buffer);
    return `/uploads/${filename}`;
  }

  submit(input: { userId: string; category: string; description: string; proofImage?: string }) {
    if (!['MISSING_CONTRIBUTION', 'DEBT_CALCULATION', 'OTHER'].includes(input.category)) {
      throw new BadRequestException('Catégorie de réclamation invalide.');
    }
    if (!input.description || input.description.trim().length < 5) {
      throw new BadRequestException('Veuillez décrire votre réclamation (5 caractères minimum).');
    }
    const cycle = this.finance.activeCycle();
    const proofImageUrl = input.proofImage ? this.saveProof(input.proofImage) : null;
    const claim = {
      id: uid(),
      user_id: input.userId,
      cycle_id: cycle.id,
      category: input.category,
      description: input.description.trim(),
      proof_image_url: proofImageUrl,
      status: 'OPEN',
      admin_response: null,
      resolved_by: null,
      resolved_at: null,
      created_at: isoNow(),
    };
    this.db.transaction(() => {
      this.db.run(
        `INSERT INTO Claims (id, user_id, cycle_id, category, description, proof_image_url, status, admin_response, resolved_by, resolved_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [claim.id, claim.user_id, claim.cycle_id, claim.category, claim.description, claim.proof_image_url, claim.status, null, null, null, claim.created_at],
      );
      this.finance.addAudit(null, 'CLAIM_OPENED', input.userId, { claimId: claim.id, category: claim.category });
    });
    return this.finance.presentClaim(claim);
  }

  forMember(userId: string) {
    return this.db
      .all<ClaimRow & { full_name: string; member_code: string }>(
        `SELECT c.*, u.full_name, u.member_code FROM Claims c JOIN Users u ON u.id = c.user_id WHERE c.user_id = ? ORDER BY c.created_at DESC`,
        userId,
      )
      .map((row) => this.finance.presentClaim(row));
  }

  all(status?: string) {
    const rows = status
      ? this.db.all<ClaimRow & { full_name: string; member_code: string }>(
          `SELECT c.*, u.full_name, u.member_code FROM Claims c JOIN Users u ON u.id = c.user_id WHERE c.status = ? ORDER BY
           CASE c.status WHEN 'OPEN' THEN 0 WHEN 'IN_REVIEW' THEN 1 ELSE 2 END, c.created_at DESC`,
          status,
        )
      : this.db.all<ClaimRow & { full_name: string; member_code: string }>(
          `SELECT c.*, u.full_name, u.member_code FROM Claims c JOIN Users u ON u.id = c.user_id ORDER BY
           CASE c.status WHEN 'OPEN' THEN 0 WHEN 'IN_REVIEW' THEN 1 ELSE 2 END, c.created_at DESC`,
        );
    return rows.map((row) => this.finance.presentClaim(row));
  }

  resolve(input: {
    claimId: string;
    adminId: string;
    status: 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'REJECTED';
    adminResponse?: string;
    regularization?: { month: number; amount: number; fundType?: 'SAVINGS' | 'SOCIAL' };
  }) {
    const claim = this.db.one<ClaimRow>('SELECT * FROM Claims WHERE id = ?', input.claimId);
    if (!claim) throw new NotFoundException('Réclamation introuvable.');
    if (!['OPEN', 'IN_REVIEW', 'RESOLVED', 'REJECTED'].includes(input.status)) throw new BadRequestException('Statut invalide.');
    if (input.status === 'REJECTED' && !input.adminResponse?.trim()) {
      throw new BadRequestException('Un motif est obligatoire pour rejeter une réclamation.');
    }
    let regularizationResult: unknown = null;
    this.db.transaction(() => {
      this.db.run(
        'UPDATE Claims SET status = ?, admin_response = ?, resolved_by = ?, resolved_at = ? WHERE id = ?',
        [input.status, input.adminResponse || null, input.adminId, input.status === 'RESOLVED' || input.status === 'REJECTED' ? isoNow() : null, input.claimId],
      );
      if (input.status === 'RESOLVED' && input.regularization) {
        regularizationResult = this.finance.recordContribution({
          memberId: claim.user_id,
          monthNumber: input.regularization.month,
          amount: Math.round(input.regularization.amount * 100),
          fundType: input.regularization.fundType || 'SAVINGS',
          adminId: input.adminId,
        });
      }
      this.finance.addAudit(input.adminId, 'CLAIM_PROCESSED', claim.user_id, {
        claimId: claim.id,
        status: input.status,
        response: input.adminResponse,
      });
      this.finance.addNotification(
        claim.user_id,
        claim.cycle_id,
        'CLAIM',
        'Votre réclamation a été traitée',
        input.status === 'RESOLVED' ? 'Votre réclamation a été résolue. Consultez le détail.' : 'Une réponse a été apportée à votre réclamation.',
        null,
      );
    });
    return {
      claim: this.finance.presentClaim(this.db.one<ClaimRow>('SELECT * FROM Claims WHERE id = ?', input.claimId)!),
      regularization: regularizationResult,
    };
  }
}
