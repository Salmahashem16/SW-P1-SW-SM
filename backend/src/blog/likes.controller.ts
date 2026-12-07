import { Controller, Delete, Param, Put, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { LikesService } from './likes.service';

/** BLG-06: returns { liked, likeCount }. */
@ApiTags('Blog Likes')
@ApiCookieAuth('access_token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('registeredUser')
@Controller('posts/:postId/like')
export class LikesController {
  constructor(private readonly likes: LikesService) {}

  @Put()
  @ApiOperation({ summary: 'Like a published post, once (BLG-06)' })
  like(@Param('postId') postId: string, @CurrentUser() user: AuthUser) {
    return this.likes.like(user, postId);
  }

  @Delete()
  @ApiOperation({ summary: 'Remove your like from a post (BLG-06)' })
  unlike(@Param('postId') postId: string, @CurrentUser() user: AuthUser) {
    return this.likes.unlike(user, postId);
  }
}
