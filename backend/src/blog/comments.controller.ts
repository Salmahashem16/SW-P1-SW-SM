import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { PaginationQueryDto } from '../common/pagination-query.dto';
import { CommentsService } from './comments.service';
import { CreateCommentDto } from './dto/create-comment.dto';
import { UpdateCommentDto } from './dto/update-comment.dto';

/** BLG-05 */
@ApiTags('Blog Comments')
@Controller('posts/:postId/comments')
export class CommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('registeredUser')
  @ApiCookieAuth('access_token')
  @ApiOperation({
    summary: 'Comment on a published post, max 500 characters (BLG-05)',
  })
  create(
    @Param('postId') postId: string,
    @Body() dto: CreateCommentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.comments.create(user, postId, dto);
  }

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: "A published post's comments, oldest first (BLG-05)",
  })
  list(
    @Param('postId') postId: string,
    @Query() query: PaginationQueryDto,
    @CurrentUser() viewer: AuthUser | null,
  ) {
    return this.comments.list(postId, viewer, query);
  }
}

/** BLG-07: a user manages their own comments. */
@ApiTags('Blog Comments')
@ApiCookieAuth('access_token')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('registeredUser')
@Controller('comments')
export class OwnCommentsController {
  constructor(private readonly comments: CommentsService) {}

  @Patch(':id')
  @ApiOperation({ summary: 'Edit your own comment (BLG-07)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCommentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.comments.update(user, id, dto);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete your own comment (BLG-07)' })
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.comments.remove(user, id);
  }
}
