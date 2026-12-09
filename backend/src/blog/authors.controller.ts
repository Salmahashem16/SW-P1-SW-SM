import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { AuthorPageQueryDto } from './dto/author-page-query.dto';
import { PostsService } from './posts.service';

/** BLG-12: public author page. */
@ApiTags('Blog Posts')
@Controller('authors')
export class AuthorsController {
  constructor(private readonly posts: PostsService) {}

  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary:
      "An author's name, join date, published posts and public itineraries (BLG-12)",
  })
  findOne(
    @Param('id') id: string,
    @Query() query: AuthorPageQueryDto,
    @CurrentUser() viewer: AuthUser | null,
  ) {
    return this.posts.authorPage(id, query, viewer);
  }
}
