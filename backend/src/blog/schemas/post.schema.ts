import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

import { moderationFieldsPlugin } from '../../moderation/moderation-fields.plugin';

export const POST_STATUSES = ['draft', 'published'] as const;
export type PostStatus = (typeof POST_STATUSES)[number];

/** BLG-08: limits shared by create (BLG-01) and later tag edits. */
export const MAX_TAGS_PER_POST = 5;
export const MAX_TAG_LENGTH = 30;
export const MAX_TITLE_LENGTH = 150;

export type PostDocument = HydratedDocument<Post>;

@Schema({ _id: true })
export class PostImage {
  _id: Types.ObjectId;

  /** Stored name from ImageStorageService, used to delete the file (BLG-10). */
  @Prop({ required: true })
  filename: string;

  /** Public URL: /api/uploads/:filename (GEN-08). */
  @Prop({ required: true })
  url: string;
}

export const PostImageSchema = SchemaFactory.createForClass(PostImage);

/** BLG-01: a blog post written by a registered user. */
@Schema({ timestamps: true })
export class Post {
  _id: Types.ObjectId;

  /** Named authorId so moderation (CONTENT_MODELS.post) can find the author. */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  })
  authorId: Types.ObjectId;

  @Prop({ required: true, trim: true, maxlength: MAX_TITLE_LENGTH })
  title: string;

  @Prop({ required: true, trim: true })
  body: string;

  /** Stored lower-case so tag filters and tag pages match exactly (BLG-02, BLG-08). */
  @Prop({ type: [String], default: [], index: true })
  tags: string[];

  @Prop({ type: [PostImageSchema], default: [] })
  images: PostImage[];

  @Prop({
  type: String,
  required: true,
  enum: POST_STATUSES,
  default: 'draft',
  index: true,
})
status: PostStatus;

  /** Set the first time the post is published; used to sort the public list. */
  @Prop({ type: Date, default: null })
  publishedAt: Date | null;

  /** Kept in sync by likes (BLG-06) and comments (BLG-05). */
  @Prop({ default: 0, min: 0 })
  likeCount: number;

  @Prop({ default: 0, min: 0 })
  commentCount: number;

  createdAt?: Date;
  updatedAt?: Date;
}

export const PostSchema = SchemaFactory.createForClass(Post);

// GEN-10: admins can hide reported posts.
PostSchema.plugin(moderationFieldsPlugin);

PostSchema.index({ status: 1, publishedAt: -1 });
