import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import type { QueryFilter } from 'mongoose';

import { DomainEvents } from '../common/events/domain-events';
import type {
  DomainEventMap,
  DomainEventName,
} from '../common/events/domain-events';
import type { ListNotificationsQueryDto } from './dto/list-notifications-query.dto';
import * as messages from './notification-messages';
import type { NotificationDraft } from './notification-messages';
import { Notification } from './schemas/notification.schema';

type NotificationDoc = Notification & { _id: Types.ObjectId };

/** Which message builder handles which event. */
const BUILDERS: {
  [K in DomainEventName]: (e: DomainEventMap[K]) => NotificationDraft[];
} = {
  'hotelBooking.confirmed': messages.hotelBookingConfirmed,
  'hotelBooking.cancelled': messages.hotelBookingCancelled,
  'flightBooking.confirmed': messages.flightBookingConfirmed,
  'flightBooking.cancelled': messages.flightBookingCancelled,
  'booking.refunded': messages.bookingRefunded,
  'flight.scheduleChanged': messages.flightScheduleChanged,
  'account.suspended': messages.accountSuspended,
  'account.reactivated': messages.accountReactivated,
  'provider.deactivated': messages.providerDeactivated,
  'provider.reactivated': messages.providerReactivated,
};

function toResponse(n: NotificationDoc) {
  return {
    id: n._id.toString(),
    type: n.type,
    title: n.title,
    message: n.message,
    link: n.link,
    isRead: n.isRead,
    readAt: n.readAt,
    createdAt: n.createdAt,
  };
}

/**
 * GEN-01: in-app notifications. Listens to the domain events other modules
 * emit (bookings, refunds, flight changes, suspensions) and stores one
 * notification per recipient. Users read only their own.
 */
@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<Notification>,
    private readonly events: DomainEvents,
  ) {}

  onModuleInit() {
    for (const name of Object.keys(BUILDERS) as DomainEventName[]) {
      this.listen(name);
    }
  }

  private listen<K extends DomainEventName>(name: K) {
    const build = BUILDERS[name] as (e: DomainEventMap[K]) => NotificationDraft[];
    this.events.on(name, async (payload) => {
      await this.createMany(build(payload));
    });
  }

  /** Stores the notifications; ids that aren't valid users are skipped. */
  async createMany(drafts: NotificationDraft[]): Promise<number> {
    const valid = drafts.filter((d) => isValidObjectId(d.userId));
    if (valid.length < drafts.length) {
      this.logger.warn(
        `Skipped ${drafts.length - valid.length} notification(s) with an invalid user id`,
      );
    }
    if (valid.length === 0) {
      return 0;
    }

    await this.notificationModel.insertMany(
      valid.map((d) => ({ ...d, userId: new Types.ObjectId(d.userId) })),
    );
    return valid.length;
  }

  /** GEN-01 / GEN-05: the user's notifications, newest first. */
  async list(userId: string, query: ListNotificationsQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const owner = new Types.ObjectId(userId);

    const filter: QueryFilter<Notification> = {
      userId: owner,
      ...(query.unreadOnly ? { isRead: false } : {}),
    };

    const [items, total, unreadCount] = await Promise.all([
      this.notificationModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<NotificationDoc[]>(),
      this.notificationModel.countDocuments(filter),
      this.notificationModel.countDocuments({ userId: owner, isRead: false }),
    ]);

    return {
      items: items.map(toResponse),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      unreadCount,
    };
  }

  /** GEN-01: number shown on the bell. */
  async unreadCount(userId: string) {
    const count = await this.notificationModel.countDocuments({
      userId: new Types.ObjectId(userId),
      isRead: false,
    });
    return { unreadCount: count };
  }

  /** GEN-01: mark one of your own notifications as read. */
  async markRead(userId: string, id: string) {
    if (!isValidObjectId(id)) {
      throw new NotFoundException('Notification not found');
    }

    const owner = new Types.ObjectId(userId);
    const updated = await this.notificationModel
      .findOneAndUpdate(
        // Only the owner's: someone else's id is simply "not found".
        { _id: new Types.ObjectId(id), userId: owner },
        [
          {
            $set: {
              isRead: true,
              // Keep the first read time if it was already read.
              readAt: { $ifNull: ['$readAt', '$$NOW'] },
            },
          },
        ],
        { returnDocument: 'after', updatePipeline: true },
      )
      .lean<NotificationDoc>();

    if (!updated) {
      throw new NotFoundException('Notification not found');
    }
    return toResponse(updated);
  }

  /** GEN-01: mark all of your notifications as read. */
  async markAllRead(userId: string) {
    const result = await this.notificationModel.updateMany(
      { userId: new Types.ObjectId(userId), isRead: false },
      { $set: { isRead: true, readAt: new Date() } },
    );
    return { updated: result.modifiedCount, unreadCount: 0 };
  }
}
