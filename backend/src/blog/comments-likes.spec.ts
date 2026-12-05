import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';

import type { AuthUser } from '../auth/auth.types';
import { CommentsService } from './comments.service';
import { LikesService } from './likes.service';

type QueryMock<T> = {
  select: jest.Mock;
  lean: jest.Mock;
  sort: jest.Mock;
  skip: jest.Mock;
  limit: jest.Mock;
  populate: jest.Mock;
  exec: jest.Mock<Promise<T>>;
};

/** A chainable query mock: every builder method returns itself, exec resolves. */
function query<T>(result: T): QueryMock<T> {
  const q: QueryMock<T> = {
    select: jest.fn(() => q),
    lean: jest.fn(() => q),
    sort: jest.fn(() => q),
    skip: jest.fn(() => q),
    limit: jest.fn(() => q),
    populate: jest.fn(() => q),
    exec: jest.fn(async () => result),
  };
  return q;
}

const userId = new Types.ObjectId();
const postId = new Types.ObjectId();
const user = { userId: userId.toString(), role: 'registeredUser' } as AuthUser;

function postModel(post: object | null = { _id: postId, likeCount: 3 }) {
  return {
    findOne: jest.fn(() => query(post)),
    findById: jest.fn(() => query(post)),
    updateOne: jest.fn(() => query({ modifiedCount: 1 })),
  };
}

describe('BLG-05 comments', () => {
  function setup(post: object | null = { _id: postId }) {
    const commentId = new Types.ObjectId();
    const saved = {
      _id: commentId,
      postId,
      authorId: { _id: userId, name: 'Eyad' },
      body: 'Nice trip',
      createdAt: new Date(),
    };
    const commentModel = {
      create: jest.fn(async (doc: object) => ({ _id: commentId, ...doc })),
      findById: jest.fn(() => query(saved)),
      find: jest.fn(() => query([saved])),
      countDocuments: jest.fn(() => query(1)),
      findOneAndDelete: jest.fn(() => query({ _id: commentId, postId })),
      deleteMany: jest.fn(() => query({ deletedCount: 2 })),
    };
    const posts = postModel(post);
    const moderation = { registerDeleteHandler: jest.fn() };
    const service = new CommentsService(
      commentModel as never,
      posts as never,
      moderation as never,
    );
    return { service, commentModel, posts, moderation, saved };
  }

  it('adds a comment to a published post and raises the count', async () => {
    const { service, commentModel, posts } = setup();

    const result = await service.create(user, postId.toString(), {
      body: 'Nice trip',
    });

    expect(commentModel.create).toHaveBeenCalledWith(
      expect.objectContaining({ postId, body: 'Nice trip' }),
    );
    expect(posts.updateOne).toHaveBeenCalledWith(
      { _id: postId },
      { $inc: { commentCount: 1 } },
    );
    expect(result).toMatchObject({
      body: 'Nice trip',
      author: { id: userId.toString(), name: 'Eyad' },
      isAuthor: true,
    });
  });

  it('only looks for published posts', async () => {
    const { service, posts } = setup();

    await service.create(user, postId.toString(), { body: 'Hi' });

    const filter = (posts.findOne.mock.calls[0] as unknown[])[0];
    expect(JSON.stringify(filter)).toContain('"status":"published"');
  });

  it('rejects comments on drafts or missing posts with 404', async () => {
    const { service, commentModel } = setup(null);

    await expect(
      service.create(user, postId.toString(), { body: 'Hi' }),
    ).rejects.toThrow(NotFoundException);
    expect(commentModel.create).not.toHaveBeenCalled();
  });

  it('rejects an invalid post id with 404', async () => {
    const { service } = setup();

    await expect(
      service.create(user, 'not-an-id', { body: 'Hi' }),
    ).rejects.toThrow(NotFoundException);
  });

  it('lists comments oldest first', async () => {
    const { service, commentModel } = setup();

    const result = await service.list(postId.toString(), null, {});

    const q = commentModel.find.mock.results[0].value as ReturnType<
      typeof query
    >;
    expect(q.sort).toHaveBeenCalledWith({ createdAt: 1, _id: 1 });
    expect(result).toMatchObject({ total: 1, page: 1, limit: 10 });
    expect(result.items[0].isAuthor).toBe(false);
  });

  it('lowers the count when a comment is deleted by moderation', async () => {
    const { service, posts, moderation } = setup();

    expect(moderation.registerDeleteHandler).toHaveBeenCalledWith(
      'comment',
      expect.any(Function),
    );

    await service.removeById(new Types.ObjectId().toString());

    expect(posts.updateOne).toHaveBeenCalledWith(
      { _id: postId, commentCount: { $gt: 0 } },
      { $inc: { commentCount: -1 } },
    );
  });
});

describe('BLG-06 likes', () => {
  function setup(upserted = 1, post: object | null = { _id: postId, likeCount: 3 }) {
    const likeModel = {
      updateOne: jest.fn(() => query({ upsertedCount: upserted })),
      deleteOne: jest.fn(() => query({ deletedCount: upserted })),
      exists: jest.fn(() => query(upserted ? { _id: 1 } : null)),
      deleteMany: jest.fn(() => query({ deletedCount: 1 })),
    };
    const posts = postModel(post);
    const service = new LikesService(likeModel as never, posts as never);
    return { service, likeModel, posts };
  }

  it('likes a post and raises the count the first time', async () => {
    const { service, posts } = setup(1);

    const result = await service.like(user, postId.toString());

    expect(posts.updateOne).toHaveBeenCalledWith(
      { _id: postId },
      { $inc: { likeCount: 1 } },
    );
    expect(result).toEqual({ liked: true, likeCount: 3 });
  });

  it('does not count a second like by the same user', async () => {
    const { service, posts } = setup(0);

    const result = await service.like(user, postId.toString());

    expect(posts.updateOne).not.toHaveBeenCalled();
    expect(result.liked).toBe(true);
  });

  it('treats a duplicate-key race as already liked', async () => {
    const { service, likeModel, posts } = setup();
    likeModel.updateOne.mockReturnValueOnce({
      exec: jest.fn(async () => {
        throw Object.assign(new Error('dup'), { code: 11000 });
      }),
    } as never);

    await expect(service.like(user, postId.toString())).resolves.toEqual({
      liked: true,
      likeCount: 3,
    });
    expect(posts.updateOne).not.toHaveBeenCalled();
  });

  it('removes a like and lowers the count', async () => {
    const { service, posts } = setup(1);

    const result = await service.unlike(user, postId.toString());

    expect(posts.updateOne).toHaveBeenCalledWith(
      { _id: postId, likeCount: { $gt: 0 } },
      { $inc: { likeCount: -1 } },
    );
    expect(result.liked).toBe(false);
  });

  it('removing a like that does not exist changes nothing', async () => {
    const { service, posts } = setup(0);

    await service.unlike(user, postId.toString());

    expect(posts.updateOne).not.toHaveBeenCalled();
  });

  it('rejects liking a draft or missing post with 404', async () => {
    const { service, likeModel } = setup(1, null);

    await expect(service.like(user, postId.toString())).rejects.toThrow(
      NotFoundException,
    );
    expect(likeModel.updateOne).not.toHaveBeenCalled();
  });

  it('a guest has not liked anything', async () => {
    const { service, likeModel } = setup(1);

    await expect(service.isLikedBy(postId, null)).resolves.toBe(false);
    expect(likeModel.exists).not.toHaveBeenCalled();
  });
});
