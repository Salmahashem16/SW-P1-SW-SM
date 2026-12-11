import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import type { QueryFilter } from 'mongoose';

import type { AuthUser } from '../auth/auth.types';
import type { PaginationQueryDto } from '../common/pagination-query.dto';
import { ContentModerationService } from '../moderation/content-moderation.service';
import { visibleTo } from '../moderation/moderation-fields.plugin';
import type { CreateCommentDto } from './dto/create-comment.dto';
import type { UpdateCommentDto } from './dto/update-comment.dto';
import { findPublishedPost } from './post-access';
import { Comment } from './schemas/comment.schema';
import { Post } from './schemas/post.schema';

/** What populate('authorId', 'name') gives back. */
type PopulatedAuthor = { _id: Types.ObjectId; name: string } | null;

type CommentWithAuthor = Omit<Comment, 'authorId'> & {
  authorId: PopulatedAuthor | Types.ObjectId;
};

export type CommentView = {
  id: string;
  body: string;
  author: { id: string | null; name: string };
  createdAt?: Date;
  updatedAt?: Date;
  isAuthor: boolean;
};

function toView(comment: CommentWithAuthor, viewer: AuthUser | null): CommentView {
  const author =
    comment.authorId && 'name' in comment.authorId
      ? { id: comment.authorId._id.toString(), name: comment.authorId.name }
      : {
          // The author's account no longer exists.
          id: comment.authorId ? comment.authorId.toString() : null,
          name: 'Deleted user',
        };

  return {
    id: comment._id.toString(),
    body: comment.body,
    author,
    createdAt: comment.createdAt,
    updatedAt: comment.updatedAt,
    isAuthor: viewer !== null && author.id === viewer.userId,
  };
}

/** BLG-05: comments on published posts. */
@Injectable()
export class CommentsService {
  constructor(
    @InjectModel(Comment.name) private readonly commentModel: Model<Comment>,
    @InjectModel(Post.name) private readonly postModel: Model<Post>,
    moderation: ContentModerationService,
  ) {
    // GEN-10: when an admin deletes a comment, keep the post's count right.
    moderation.registerDeleteHandler('comment', (id) => this.removeById(id));
  }

  /** BLG-05: add a non-empty comment (max 500 characters) to a published post. */
  async create(user: AuthUser, postId: string, dto: CreateCommentDto) {
    const post = await findPublishedPost(this.postModel, postId, user);

    const comment = await this.commentModel.create({
      postId: post._id,
      authorId: new Types.ObjectId(user.userId),
      body: dto.body,
    });

    await this.postModel
      .updateOne({ _id: post._id }, { $inc: { commentCount: 1 } })
      .exec();

    const saved = await this.commentModel
      .findById(comment._id)
      .populate('authorId', 'name')
      .lean<CommentWithAuthor>()
      .exec();

    return toView(saved ?? (comment.toObject() as CommentWithAuthor), user);
  }

  /** BLG-05: a published post's comments, oldest first, paginated. */
  async list(postId: string, viewer: AuthUser | null, query: PaginationQueryDto) {
    const post = await findPublishedPost(this.postModel, postId, viewer);
    return this.listForPost(post._id, viewer, query);
  }

  /**
   * Comments for a post already checked by the caller (the post page,
   * BLG-02). Hidden comments are shown only to their author and admins.
   */
  async listForPost(
    postId: Types.ObjectId,
    viewer: AuthUser | null,
    query: PaginationQueryDto = {},
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const filter: QueryFilter<Comment> = {
      $and: [{ postId }, visibleTo('comment', viewer)],
    };

    const [comments, total] = await Promise.all([
      this.commentModel
        .find(filter)
        .sort({ createdAt: 1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('authorId', 'name')
        .lean<CommentWithAuthor[]>()
        .exec(),
      this.commentModel.countDocuments(filter).exec(),
    ]);

    return {
      items: comments.map((comment) => toView(comment, viewer)),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * BLG-07: edit your own comment. The post must still be published and
   * visible to you. Someone else's comment gives 404 (not 403), so comment
   * ids can't be probed.
   */
  async update(user: AuthUser, id: string, dto: UpdateCommentDto) {
    const comment = await this.findOwnComment(user, id);
    await findPublishedPost(this.postModel, comment.postId.toString(), user);

    const updated = await this.commentModel
      .findOneAndUpdate(
        { _id: comment._id, authorId: comment.authorId },
        { $set: { body: dto.body } },
        { returnDocument: 'after', runValidators: true },
      )
      .populate('authorId', 'name')
      .lean<CommentWithAuthor>()
      .exec();

    if (!updated) {
      // Deleted between the read and the write.
      throw new NotFoundException('Comment not found');
    }

    return toView(updated, user);
  }

  /**
   * BLG-07: delete your own comment. Works even if the post was since moved
   * back to draft, so users can always remove what they wrote.
   */
  async remove(user: AuthUser, id: string) {
    const comment = await this.findOwnComment(user, id);
    await this.removeById(comment._id.toString());

    return { message: 'Comment deleted' };
  }

  private async findOwnComment(user: AuthUser, id: string) {
    if (!isValidObjectId(id)) {
      throw new NotFoundException('Comment not found');
    }

    const comment = await this.commentModel
      .findOne({ _id: id, authorId: new Types.ObjectId(user.userId) })
      .select('_id postId authorId')
      .lean<Pick<Comment, '_id' | 'postId' | 'authorId'>>()
      .exec();

    if (!comment) {
      throw new NotFoundException('Comment not found');
    }

    return comment;
  }

  /** Deletes one comment and lowers its post's comment count. */
  async removeById(id: string): Promise<void> {
    const comment = await this.commentModel
      .findOneAndDelete({ _id: new Types.ObjectId(id) })
      .lean()
      .exec();

    if (comment) {
      await this.postModel
        .updateOne(
          { _id: comment.postId, commentCount: { $gt: 0 } },
          { $inc: { commentCount: -1 } },
        )
        .exec();
    }
  }

  /** Called when a post is deleted (BLG-04). */
  async deleteForPost(postId: Types.ObjectId): Promise<void> {
    await this.commentModel.deleteMany({ postId }).exec();
  }
}
