import { NotFoundException } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';
import type { Model } from 'mongoose';

import type { AuthUser } from '../auth/auth.types';
import { visibleTo } from '../moderation/moderation-fields.plugin';
import type { Post } from './schemas/post.schema';

/**
 * BLG-05 / BLG-06: comments and likes are only for published posts the
 * viewer can see (hidden posts follow GEN-10). Drafts and missing posts
 * both give 404, so a draft's existence is not revealed.
 */
export async function findPublishedPost(
  postModel: Model<Post>,
  id: string,
  viewer: AuthUser | null,
): Promise<Pick<Post, '_id' | 'likeCount' | 'commentCount'>> {
  if (!isValidObjectId(id)) {
    throw new NotFoundException('Post not found');
  }

  const post = await postModel
    .findOne({
      $and: [{ _id: id, status: 'published' }, visibleTo('post', viewer)],
    })
    .select('_id likeCount commentCount')
    .lean<Pick<Post, '_id' | 'likeCount' | 'commentCount'>>()
    .exec();

  if (!post) {
    throw new NotFoundException('Post not found');
  }

  return post;
}
