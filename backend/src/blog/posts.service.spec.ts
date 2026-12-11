import { PostsService } from './posts.service';
import { Types } from 'mongoose';
import {
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types';

describe('BLG-03 and BLG-04', () => {
  const userId = new Types.ObjectId();
  const postId = new Types.ObjectId();

  const user = {
    userId: userId.toString(),
    role: 'registeredUser',
  } as AuthUser;

  function setup(owned = true) {
    const post = {
      _id: postId,
      authorId: userId,
      title: 'My trip',
      body: 'My travel experience',
      status: 'draft',
      tags: [],
      images: [
        {
          filename: 'test.jpg',
          url: '/api/uploads/test.jpg',
        },
      ],
      publishedAt: null as Date | null,
      likeCount: 0,
      commentCount: 0,
      save: jest.fn(async () => undefined),
    };

    const model = {
      find: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      lean: jest.fn(async () => [post]),
      countDocuments: jest.fn(async () => 1),
      findOne: jest.fn(() => ({
        exec: async () => owned ? post : null,
      })),
      findOneAndDelete: jest.fn(() => ({
        exec: async () => owned ? post : null,
      })),
    };

    const images = {
      removeAll: jest.fn(async () => undefined),
    };

    // BLG-05 / BLG-06 dependencies, not under test here.
    const comments = { deleteForPost: jest.fn(async () => undefined) };
    const likes = { deleteForPost: jest.fn(async () => undefined) };

    const service = new PostsService(
      model as never,
      images as never,
      comments as never,
      likes as never,
      // BLG-09 / BLG-12 dependencies, not under test here.
      {} as never,
      {} as never,
    );

    jest.spyOn(service, 'findOne').mockResolvedValue(
      { id: postId.toString() } as never,
    );

    return { service, model, post, images };
  }

  it('BLG-03: lists only the users own posts', async () => {
    const { service, model } = setup();

    const result = await service.listMine(user, {});

    expect(result.items).toHaveLength(1);
    expect(result.items[0].title).toBe('My trip');

    expect(model.find).toHaveBeenCalledWith(
      expect.objectContaining({
        $and: expect.arrayContaining([
          { authorId: userId },
        ]),
      }),
    );
  });

  it('BLG-03: filters posts by status', async () => {
    const { service, model } = setup();

    await service.listMine(user, {
      status: 'draft',
    });

    expect(model.find).toHaveBeenCalledWith(
      expect.objectContaining({
        $and: expect.arrayContaining([
          { status: 'draft' },
        ]),
      }),
    );
  });

  it('BLG-04: updates an owned post', async () => {
    const { service, post } = setup();

    await service.update(postId.toString(), user, {
      title: 'Updated trip',
    });

    expect(post.title).toBe('Updated trip');
    expect(post.save).toHaveBeenCalled();
  });

  it('BLG-04: sets publication date', async () => {
    const { service, post } = setup();

    await service.update(postId.toString(), user, {
      status: 'published',
    });

    expect(post.status).toBe('published');
    expect(post.publishedAt).toBeInstanceOf(Date);
  });

  it('BLG-04: rejects empty updates', async () => {
    const { service } = setup();

    await expect(
      service.update(postId.toString(), user, {}),
    ).rejects.toThrow(BadRequestException);
  });

  it('BLG-04: deletes an owned post and its images', async () => {
    const { service, images } = setup();

    const result = await service.remove(
      postId.toString(),
      user,
    );

    expect(result.message).toBe(
      'Post deleted successfully',
    );

    expect(images.removeAll).toHaveBeenCalledWith([
      'test.jpg',
    ]);
  });

  it('BLG-04: rejects editing another users post', async () => {
    const { service } = setup(false);

    await expect(
      service.update(postId.toString(), user, {
        title: 'Unauthorized edit',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('BLG-04: rejects deleting another users post', async () => {
    const { service, images } = setup(false);

    await expect(
      service.remove(postId.toString(), user),
    ).rejects.toThrow(NotFoundException);

    expect(images.removeAll).not.toHaveBeenCalled();
  });
});
