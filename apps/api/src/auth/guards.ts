import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AuthService } from './auth.service';

export interface AuthenticatedRequest extends Request {
  userId?: string;
  adminId?: string;
  isTempSession?: boolean;
}

export const ALLOW_TEMP = 'allowTemp';
export const AllowTemp = () => SetMetadata(ALLOW_TEMP, true);

function extractToken(request: Request): string {
  const header = request.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Jeton d’authentification requis.');
  return header.slice(7).trim();
}

@Injectable()
export class MemberGuard implements CanActivate {
  constructor(private readonly auth: AuthService, private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const session = this.auth.verifyMemberToken(extractToken(request));
    request.userId = session.userId;
    request.isTempSession = session.temp;
    if (session.temp && !this.reflector.getAllAndOverride<boolean>(ALLOW_TEMP, [context.getHandler(), context.getClass()])) {
      throw new ForbiddenException('Vous devez d’abord choisir un nouveau mot de passe.');
    }
    return true;
  }
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly auth: AuthService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    request.adminId = this.auth.verifyAdminToken(extractToken(request)).adminId;
    return true;
  }
}
