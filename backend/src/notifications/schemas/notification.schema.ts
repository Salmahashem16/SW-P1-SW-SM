import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

/** GEN-01: what the notification is about. */
export const NOTIFICATION_TYPES = [
  'bookingConfirmed',
  'bookingCancelled',
  'refundIssued',
  'flightScheduleChanged',
  'accountSuspended',
  'accountReactivated',
  'providerDeactivated',
  'providerReactivated',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export type NotificationDocument = HydratedDocument<Notification>;

/** GEN-01: one in-app notification for one user. */
@Schema({ timestamps: true })
export class Notification {
  _id: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, required: true, enum: NOTIFICATION_TYPES })
  type: NotificationType;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ required: true, trim: true })
  message: string;

  /**
   * Frontend path to open when the notification is clicked, e.g.
   * /bookings/flights/:id. Null when there is nothing to open.
   */
  @Prop({ type: String, default: null })
  link: string | null;

  @Prop({ default: false })
  isRead: boolean;

  @Prop({ type: Date, default: null })
  readAt: Date | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);

// The list (newest first) and the unread count are always per user.
NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, isRead: 1 });
