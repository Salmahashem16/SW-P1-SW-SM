import { Injectable } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import type { AuthUser } from '../auth.types';

/**
 * For public routes that show more to a logged-in user (for example an
 * author seeing their own draft). Never rejects: a missing, invalid or
 * expired cookie just leaves req.user as null, so the route runs as a guest.
 *
 *   @UseGuards(OptionalJwtAuthGuard)
 *   findOne(@CurrentUser() viewer: AuthUser | null) { ... }
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    try {
      await (super.canActivate(context) as Promise<boolean>);
    } catch {
      // Treat any authentication failure as a guest request.
    }
    return true;
  }

  handleRequest<TUser = AuthUser | null>(
    _err: unknown,
    user: AuthUser | false,
  ): TUser {
    return (user || null) as TUser;
  }
}
