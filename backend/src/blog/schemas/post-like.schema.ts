import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type PostLikeDocument = HydratedDocument<PostLike>;

/** BLG-06: one row per user who likes a post. */
@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class PostLike {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Post', required: true })
  postId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  createdAt?: Date;
}

export const PostLikeSchema = SchemaFactory.createForClass(PostLike);

// A user can like a post only once, even if two requests race (BLG-06).
PostLikeSchema.index({ postId: 1, userId: 1 }, { unique: true });
