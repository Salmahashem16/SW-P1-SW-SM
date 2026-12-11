import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

import { moderationFieldsPlugin } from '../../moderation/moderation-fields.plugin';

/** BLG-05: comments are non-empty and at most 500 characters. */
export const MAX_COMMENT_LENGTH = 500;

export type CommentDocument = HydratedDocument<Comment>;

/**
 * BLG-05: a comment on a published post. The model name "Comment" and the
 * authorId field are what moderation expects (CONTENT_MODELS.comment).
 */
@Schema({ timestamps: true })
export class Comment {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Post', required: true })
  postId: Types.ObjectId;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  authorId: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: MAX_COMMENT_LENGTH })
  body: string;

  createdAt?: Date;
  updatedAt?: Date;
}

export const CommentSchema = SchemaFactory.createForClass(Comment);

// GEN-10: admins can hide reported comments.
CommentSchema.plugin(moderationFieldsPlugin);

// Chronological list per post (BLG-05).
CommentSchema.index({ postId: 1, createdAt: 1, _id: 1 });
