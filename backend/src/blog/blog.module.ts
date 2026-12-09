import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';

import { UploadsModule } from '../common/uploads/uploads.module';
import { ModerationModule } from '../moderation/moderation.module';
import { UsersModule } from '../users/users.module';
import { AuthorsController } from './authors.controller';
import {
  CommentsController,
  OwnCommentsController,
} from './comments.controller';
import { CommentsService } from './comments.service';
import { LikesController } from './likes.controller';
import { LikesService } from './likes.service';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { TagsController } from './tags.controller';
import { Comment, CommentSchema } from './schemas/comment.schema';
import { PostLike, PostLikeSchema } from './schemas/post-like.schema';
import { Post, PostSchema } from './schemas/post.schema';

/** Blog & community (BLG-xx). */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Post.name, schema: PostSchema },
      { name: Comment.name, schema: CommentSchema },
      { name: PostLike.name, schema: PostLikeSchema },
    ]),
    UploadsModule,
    // BLG-09 / BLG-12: the User model, for author-name search and author pages.
    UsersModule,
    // CommentsService registers the comment delete handler (GEN-10).
    ModerationModule,
  ],
  controllers: [
    PostsController,
    CommentsController,
    OwnCommentsController,
    LikesController,
    TagsController,
    AuthorsController,
  ],
  providers: [PostsService, CommentsService, LikesService],
  exports: [MongooseModule],
})
export class BlogModule {}
