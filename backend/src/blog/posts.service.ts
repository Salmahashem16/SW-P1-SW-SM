import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Model, Types } from 'mongoose';
import type { QueryFilter } from 'mongoose';
import type { UpdatePostDto } from './dto/update-post.dto';
import type { ListOwnPostsQueryDto } from './dto/list-own-posts-query.dto';
import type { AuthUser } from '../auth/auth.types';
import type { UploadedImage } from '../common/uploads/image-upload';
import { ImageStorageService } from '../common/uploads/image-storage.service';
import { CommentsService } from './comments.service';
import { LikesService } from './likes.service';
import { canView, visibleTo } from '../moderation/moderation-fields.plugin';
import type { CreatePostDto } from './dto/create-post.dto';
import type { ListPostsQueryDto } from './dto/list-posts-query.dto';
import { Post } from './schemas/post.schema';
import type { PostDocument } from './schemas/post.schema';

const EXCERPT_LENGTH = 200;

/** What populate('authorId', 'name') gives back. */
type PopulatedAuthor = { _id: Types.ObjectId; name: string } | null;

type PostWithAuthor = Omit<Post, 'authorId'> & {
  _id: Types.ObjectId;
  authorId: PopulatedAuthor | Types.ObjectId;
};

function excerpt(body: string): string {
  return body.length <= EXCERPT_LENGTH
    ? body
    : `${body.slice(0, EXCERPT_LENGTH).trimEnd()}…`;
}

function toAuthor(author: PostWithAuthor['authorId']) {
  if (author && 'name' in author) {
    return { id: author._id.toString(), name: author.name };
  }
  // The author's account no longer exists.
  return { id: author ? author.toString() : null, name: 'Deleted user' };
}

@Injectable()
export class PostsService {
  constructor(
    @InjectModel(Post.name) private readonly postModel: Model<Post>,
    private readonly images: ImageStorageService,
    private readonly comments: CommentsService,
    private readonly likes: LikesService,
  ) {}

  /**
   * BLG-01: create a post as Draft or Published. Images are optional and
   * follow GEN-08 (JPG/PNG, max 5 MB, max 5 per post).
   */
  async create(
    user: AuthUser,
    dto: CreatePostDto,
    files: UploadedImage[] = [],
  ) {
    const status = dto.status ?? 'draft';
    const stored = files.length > 0 ? await this.images.saveAll(files) : [];

    let post: PostDocument;
    try {
      post = await this.postModel.create({
        authorId: new Types.ObjectId(user.userId),
        title: dto.title,
        body: dto.body,
        tags: dto.tags ?? [],
        images: stored,
        status,
        publishedAt: status === 'published' ? new Date() : null,
      });
    } catch (error) {
      // Don't leave orphaned files on disk if the post wasn't saved.
      await this.images.removeAll(stored.map((image) => image.filename));
      throw error;
    }

    return this.findOne(post._id.toString(), user);
  }

  /** BLG-02: published posts, newest first, optionally filtered by tag. */
  async listPublished(query: ListPostsQueryDto, viewer: AuthUser | null) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const filter: QueryFilter<Post> = {
      $and: [
        { status: 'published' },
        ...(query.tag ? [{ tags: query.tag }] : []),
        visibleTo('post', viewer),
      ],
    };

    const [posts, total] = await Promise.all([
      this.postModel
        .find(filter)
        .sort({ publishedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('authorId', 'name')
        .lean<PostWithAuthor[]>(),
      this.postModel.countDocuments(filter),
    ]);

    return {
      items: posts.map((post) => ({
        id: post._id.toString(),
        title: post.title,
        excerpt: excerpt(post.body),
        author: toAuthor(post.authorId),
        publishedAt: post.publishedAt,
        tags: post.tags,
        coverImage: post.images[0]?.url ?? null,
        likeCount: post.likeCount,
        commentCount: post.commentCount,
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * BLG-02: the post page. Anyone can open a published post; a draft is
   * visible only to its author. Hidden posts follow GEN-10.
   */
  async findOne(id: string, viewer: AuthUser | null) {
    if (!isValidObjectId(id)) {
      throw new NotFoundException('Post not found');
    }

    const post = await this.postModel
      .findById(id)
      .populate('authorId', 'name')
      .lean<PostWithAuthor>();

    if (!post) {
      throw new NotFoundException('Post not found');
    }

    const author = toAuthor(post.authorId);
    const isAuthor = viewer !== null && author.id === viewer.userId;
    const rawPost = { ...post, authorId: author.id } as Record<string, unknown>;

    if (
      (post.status !== 'published' && !isAuthor) ||
      !canView('post', rawPost, viewer)
    ) {
      throw new NotFoundException('Post not found');
    }

    return {
      id: post._id.toString(),
      title: post.title,
      body: post.body,
      status: post.status,
      author,
      createdAt: post.createdAt,
      publishedAt: post.publishedAt,
      updatedAt: post.updatedAt,
      tags: post.tags,
      images: post.images.map((image) => ({
        id: image._id.toString(),
        url: image.url,
      })),
      likeCount: post.likeCount,
      commentCount: post.commentCount,
      // BLG-06: whether the viewer has liked this post.
      likedByMe: await this.likes.isLikedBy(post._id, viewer),
      // BLG-05: first page of comments, oldest first. More pages:
      // GET /api/posts/:id/comments?page=2
      comments: (await this.comments.listForPost(post._id, viewer)).items,
      isAuthor,
    };
  }
  /** BLG-03: List the authenticated user's own posts. */
async listMine(
  user: AuthUser,
  query: ListOwnPostsQueryDto,
) {
  const page = query.page ?? 1;
  const limit = query.limit ?? 10;

  const filter: QueryFilter<Post> = {
    $and: [
      { authorId: new Types.ObjectId(user.userId) },
      ...(query.status ? [{ status: query.status }] : []),
      visibleTo('post', user),
    ],
  };

  const [posts, total] = await Promise.all([
    this.postModel
      .find(filter)
      .sort({ updatedAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    this.postModel.countDocuments(filter),
  ]);

  return {
    items: posts.map((post) => ({
      id: post._id.toString(),
      title: post.title,
      excerpt: excerpt(post.body),
      status: post.status,
      tags: post.tags,
      coverImage: post.images[0]?.url ?? null,
      createdAt: post.createdAt,
      updatedAt: post.updatedAt,
      publishedAt: post.publishedAt,
      likeCount: post.likeCount,
      commentCount: post.commentCount,
    })),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}
/** BLG-04: Update a post belonging to the current user. */
async update(
  id: string,
  user: AuthUser,
  dto: UpdatePostDto,
) {
  if (!isValidObjectId(id)) {
    throw new NotFoundException('Post not found');
  }

  const post = await this.postModel.findOne({
    $and: [
      {
        _id: id,
        authorId: new Types.ObjectId(user.userId),
      },
      visibleTo('post', user),
    ],
  }).exec();

  if (!post) {
    throw new NotFoundException('Post not found');
  }

  if (
    dto.title === undefined &&
    dto.body === undefined &&
    dto.status === undefined
  ) {
    throw new BadRequestException(
      'At least one field must be provided',
    );
  }

  if (dto.title !== undefined) {
    post.title = dto.title;
  }

  if (dto.body !== undefined) {
    post.body = dto.body;
  }

  if (dto.status !== undefined) {
    post.status = dto.status;

    if (dto.status === 'published' && !post.publishedAt) {
      post.publishedAt = new Date();
    }
  }

  await post.save();

  return this.findOne(id, user);
}
/** BLG-04: Delete a post belonging to the current user. */
async remove(id: string, user: AuthUser) {
  if (!isValidObjectId(id)) {
    throw new NotFoundException('Post not found');
  }

  const post = await this.postModel
    .findOneAndDelete({
      $and: [
        {
          _id: id,
          authorId: new Types.ObjectId(user.userId),
        },
        visibleTo('post', user),
      ],
    })
    .exec();

  if (!post) {
    throw new NotFoundException('Post not found');
  }

  await this.images.removeAll(
    post.images.map((image) => image.filename),
  );

  // BLG-05 / BLG-06: remove the deleted post's comments and likes too.
  await Promise.all([
    this.comments.deleteForPost(post._id),
    this.likes.deleteForPost(post._id),
  ]);

  return {
    message: 'Post deleted successfully',
  };
}
}
