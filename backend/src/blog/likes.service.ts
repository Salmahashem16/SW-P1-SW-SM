import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';

import type { AuthUser } from '../auth/auth.types';
import { findPublishedPost } from './post-access';
import { Post } from './schemas/post.schema';
import { PostLike } from './schemas/post-like.schema';

const DUPLICATE_KEY = 11000;

/** BLG-06: like a published post once, or remove the like. */
@Injectable()
export class LikesService {
  constructor(
    @InjectModel(PostLike.name) private readonly likeModel: Model<PostLike>,
    @InjectModel(Post.name) private readonly postModel: Model<Post>,
  ) {}

  /** Liking twice keeps one like; the count only goes up the first time. */
  async like(user: AuthUser, postId: string) {
    const post = await findPublishedPost(this.postModel, postId, user);
    const userId = new Types.ObjectId(user.userId);

    let added = false;
    try {
      const result = await this.likeModel
        .updateOne(
          { postId: post._id, userId },
          { $setOnInsert: { postId: post._id, userId } },
          { upsert: true },
        )
        .exec();
      added = result.upsertedCount === 1;
    } catch (error) {
      // Two requests raced; the unique index kept only one like.
      if ((error as { code?: number }).code !== DUPLICATE_KEY) {
        throw error;
      }
    }

    if (added) {
      await this.postModel
        .updateOne({ _id: post._id }, { $inc: { likeCount: 1 } })
        .exec();
    }

    return this.status(post._id, true);
  }

  /** Removing a like that does not exist changes nothing. */
  async unlike(user: AuthUser, postId: string) {
    const post = await findPublishedPost(this.postModel, postId, user);

    const result = await this.likeModel
      .deleteOne({ postId: post._id, userId: new Types.ObjectId(user.userId) })
      .exec();

    if (result.deletedCount === 1) {
      await this.postModel
        .updateOne(
          { _id: post._id, likeCount: { $gt: 0 } },
          { $inc: { likeCount: -1 } },
        )
        .exec();
    }

    return this.status(post._id, false);
  }

  /** For the post page (BLG-02): has this viewer liked the post? */
  async isLikedBy(
    postId: Types.ObjectId,
    viewer: AuthUser | null,
  ): Promise<boolean> {
    if (!viewer) {
      return false;
    }

    const like = await this.likeModel
      .exists({ postId, userId: new Types.ObjectId(viewer.userId) })
      .exec();

    return like !== null;
  }

  /** Called when a post is deleted (BLG-04). */
  async deleteForPost(postId: Types.ObjectId): Promise<void> {
    await this.likeModel.deleteMany({ postId }).exec();
  }

  private async status(postId: Types.ObjectId, liked: boolean) {
    const post = await this.postModel
      .findById(postId)
      .select('likeCount')
      .lean<Pick<Post, 'likeCount'>>()
      .exec();

    return { liked, likeCount: post?.likeCount ?? 0 };
  }
}
