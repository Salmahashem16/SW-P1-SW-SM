import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { UpdatePostDto } from './dto/update-post.dto';
import { ListOwnPostsQueryDto } from './dto/list-own-posts-query.dto';
import type { AuthUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { OptionalJwtAuthGuard } from '../auth/guards/optional-jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  imagesApiBody,
  imageUploadOptions,
  MAX_IMAGES_PER_ITEM,
} from '../common/uploads/image-upload';
import type { UploadedImage } from '../common/uploads/image-upload';
import { CreatePostDto } from './dto/create-post.dto';
import { ListPostsQueryDto } from './dto/list-posts-query.dto';
import { PostsService } from './posts.service';

@ApiTags('Blog Posts')
@Controller('posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('registeredUser')
  @ApiCookieAuth('access_token')
  @UseInterceptors(
    FilesInterceptor('images', MAX_IMAGES_PER_ITEM, imageUploadOptions),
  )
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiOperation({ summary: 'Create a blog post as Draft or Published (BLG-01)' })
  create(
    @Body() dto: CreatePostDto,
    @UploadedFiles() files: UploadedImage[] | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.posts.create(user, dto, files ?? []);
  }

  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Browse published posts, newest first, filterable by tag (BLG-02)',
  })
  list(
    @Query() query: ListPostsQueryDto,
    @CurrentUser() viewer: AuthUser | null,
  ) {
    return this.posts.listPublished(query, viewer);
  }
@Get('mine')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('registeredUser')
@ApiCookieAuth('access_token')
@ApiOperation({
  summary: 'View your own blog posts (BLG-03)',
})
listMine(
  @Query() query: ListOwnPostsQueryDto,
  @CurrentUser() user: AuthUser,
) {
  return this.posts.listMine(user, query);
}
  @Get(':id')
  @UseGuards(OptionalJwtAuthGuard)
  @ApiOperation({
    summary: 'Open a post page: published, or your own draft (BLG-02)',
  })
  findOne(@Param('id') id: string, @CurrentUser() viewer: AuthUser | null) {
    return this.posts.findOne(id, viewer);
  }
  @Patch(':id')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('registeredUser')
@ApiCookieAuth('access_token')
@ApiOperation({
  summary: 'Update your own blog post (BLG-04)',
})
update(
  @Param('id') id: string,
  @Body() dto: UpdatePostDto,
  @CurrentUser() user: AuthUser,
) {
  return this.posts.update(id, user, dto);
}

  @Post(':id/images')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('registeredUser')
  @ApiCookieAuth('access_token')
  @UseInterceptors(
    FilesInterceptor('images', MAX_IMAGES_PER_ITEM, imageUploadOptions),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody(imagesApiBody('images'))
  @ApiOperation({
    summary:
      'Attach images to your own post: JPG/PNG, max 5 MB each, max 5 per post (BLG-10, GEN-08)',
  })
  addImages(
    @Param('id') id: string,
    @UploadedFiles() files: UploadedImage[] | undefined,
    @CurrentUser() user: AuthUser,
  ) {
    return this.posts.addImages(id, user, files ?? []);
  }

  @Delete(':id/images/:imageId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('registeredUser')
  @ApiCookieAuth('access_token')
  @ApiOperation({ summary: 'Remove an image from your own post (BLG-10)' })
  removeImage(
    @Param('id') id: string,
    @Param('imageId') imageId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.posts.removeImage(id, imageId, user);
  }

@Delete(':id')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('registeredUser')
@ApiCookieAuth('access_token')
@ApiOperation({
  summary: 'Delete your own blog post (BLG-04)',
})
remove(
  @Param('id') id: string,
  @CurrentUser() user: AuthUser,
) {
  return this.posts.remove(id, user);
}
}
