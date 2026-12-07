import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';

import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { PaginationQueryDto } from '../common/pagination-query.dto';
import { TagParamDto } from './dto/tag-param.dto';
import { PostsService } from './posts.service';

/** BLG-08: clicking a tag lists the published posts that have it. */
@ApiTags('Blog Posts')
@Controller('tags')
export class TagsController {
  constructor(private readonly posts: PostsService) {}

  @Get(':tag/posts')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiParam({ name: 'tag', example: 'egypt' })
  @ApiOperation({
    summary: 'Published posts with this tag, newest first (BLG-08)',
  })
  list(
    @Param() params: TagParamDto,
    @Query() query: PaginationQueryDto,
    @CurrentUser() viewer: AuthUser | null,
  ) {
    return this.posts.listPublished(
      { page: query.page, limit: query.limit, tag: params.tag },
      viewer,
    );
  }
}
