import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { Connection, isValidObjectId, Model, Types } from 'mongoose';
import { User } from '../users/schemas/user.schema';
import type { AuthorPageQueryDto } from './dto/author-page-query.dto';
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
import { MAX_IMAGES_PER_ITEM } from '../common/uploads/image-upload';
import { Post } from './schemas/post.schema';
import type { PostDocument, PostImage } from './schemas/post.schema';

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

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function toImageViews(images: PostImage[]) {
  return images.map((image) => ({ id: image._id.toString(), url: image.url }));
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
    // BLG-09 author-name search and BLG-12 author page.
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectConnection() private readonly connection: Connection,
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
  async listPublished(
    query: ListPostsQueryDto,
    viewer: AuthUser | null,
    /** BLG-12: only this author's posts (the author page). */
    authorId?: Types.ObjectId,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const keyword = query.q?.trim();

    const conditions: QueryFilter<Post>[] = [
      { status: 'published' },
      ...(query.tag ? [{ tags: query.tag }] : []),
      ...(authorId ? [{ authorId }] : []),
      visibleTo('post', viewer),
    ];

    if (keyword) {
      // BLG-09: title, tags or author name, case-insensitive.
      const pattern = new RegExp(escapeRegex(keyword), 'i');
      const authors = await this.userModel
        .find({ name: pattern })
        .select('_id')
        .limit(1000)
        .lean()
        .exec();
      conditions.push({
        $or: [
          { title: pattern },
          { tags: pattern },
          { authorId: { $in: authors.map((a) => a._id) } },
        ],
      });
    }

    const filter: QueryFilter<Post> = { $and: conditions };

    // BLG-09: a search is ordered by interaction score, newest on ties.
    // Browsing (no keyword) stays newest first (BLG-02).
    const [posts, total] = keyword
      ? await this.searchByScore(filter, page, limit)
      : await Promise.all([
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

  /** BLG-09: likes + comments descending, then newest first. */
  private async searchByScore(
    filter: QueryFilter<Post>,
    page: number,
    limit: number,
  ): Promise<[PostWithAuthor[], number]> {
    const [result] = await this.postModel
      .aggregate<{ items: Post[]; total: { count: number }[] }>([
        { $match: filter },
        { $addFields: { score: { $add: ['$likeCount', '$commentCount'] } } },
        { $sort: { score: -1, publishedAt: -1, _id: -1 } },
        {
          $facet: {
            items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
            total: [{ $count: 'count' }],
          },
        },
      ])
      .exec();

    const items = await this.postModel.populate(result?.items ?? [], {
      path: 'authorId',
      select: 'name',
    });

    return [
      items as unknown as PostWithAuthor[],
      result?.total[0]?.count ?? 0,
    ];
  }

  /**
   * BLG-12: public author page: name, join date, published posts and
   * public itineraries. Deactivated accounts have no page (ACC-12).
   */
  async authorPage(id: string, query: AuthorPageQueryDto, viewer: AuthUser | null) {
    if (!isValidObjectId(id)) {
      throw new NotFoundException('Author not found');
    }

    const author = await this.userModel
      .findOne({ _id: id, status: { $ne: 'deactivated' } })
      .select('name createdAt')
      .lean()
      .exec();

    if (!author) {
      throw new NotFoundException('Author not found');
    }

    const posts = await this.listPublished(
      { page: query.page, limit: query.limit },
      viewer,
      author._id,
    );

    return {
      author: {
        id: author._id.toString(),
        name: author.name,
        joinedAt: author.createdAt ?? null,
      },
      posts,
      itineraries: await this.publicItinerariesOf(
        author._id,
        query.itineraryPage ?? 1,
      ),
    };
  }

  /**
   * The itineraries module owns the model; look it up by name so the blog
   * doesn't depend on that module (same approach as moderation).
   */
  private async publicItinerariesOf(ownerId: Types.ObjectId, page: number) {
    const limit = 10;
    const model = this.connection.models.Itinerary;

    if (!model) {
      return { items: [], total: 0, page, limit, totalPages: 0 };
    }

    // GEN-10: hidden itineraries are left out of public pages.
    const filter = { ownerId, isPublic: true, isHidden: { $ne: true } };

    const [rows, total] = await Promise.all([
      model
        .aggregate<{
          _id: Types.ObjectId;
          title: string;
          countries: string[];
          startDate: Date;
          dayCount: number;
        }>([
          { $match: filter },
          { $sort: { updatedAt: -1, _id: -1 } },
          { $skip: (page - 1) * limit },
          { $limit: limit },
          {
            $project: {
              title: 1,
              countries: 1,
              startDate: 1,
              dayCount: { $size: { $ifNull: ['$days', []] } },
            },
          },
        ])
        .exec(),
      model.countDocuments(filter).exec(),
    ]);

    return {
      items: rows.map((row) => ({
        id: row._id.toString(),
        title: row.title,
        countries: row.countries ?? [],
        startDate: row.startDate,
        dayCount: row.dayCount,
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
    dto.status === undefined &&
    dto.tags === undefined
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

  // BLG-08: already normalised and limited by UpdatePostDto.
  if (dto.tags !== undefined) {
    post.tags = dto.tags;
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
/**
 * BLG-10: attach images to your own post (draft or published) under GEN-08:
 * JPG/PNG, max 5 MB each, max 5 per post in total. The limit is checked in
 * the same update that adds the images, so parallel uploads can't exceed it.
 */
async addImages(id: string, user: AuthUser, files: UploadedImage[]) {
  const post = await this.findOwnPost(id, user);

  // Validates every file before writing any (400 for a bad file).
  const saved = await this.images.saveAll(files);
  const newImages = saved.map((image) => ({
    _id: new Types.ObjectId(),
    ...image,
  }));

  const updated = await this.postModel
    .findOneAndUpdate(
      {
        _id: post._id,
        authorId: post.authorId,
        $expr: {
          $lte: [
            { $add: [{ $size: '$images' }, newImages.length] },
            MAX_IMAGES_PER_ITEM,
          ],
        },
      },
      { $push: { images: { $each: newImages } } },
      { returnDocument: 'after' },
    )
    .lean<Post>()
    .exec();

  if (!updated) {
    await this.images.removeAll(saved.map((image) => image.filename));
    throw new BadRequestException(
      `A post can have at most ${MAX_IMAGES_PER_ITEM} images`,
    );
  }

  return { images: toImageViews(updated.images) };
}

/** BLG-10: remove one image from your own post and delete its file. */
async removeImage(id: string, imageId: string, user: AuthUser) {
  const post = await this.findOwnPost(id, user);

  if (!isValidObjectId(imageId)) {
    throw new NotFoundException('Image not found');
  }

  const imageOid = new Types.ObjectId(imageId);
  const before = await this.postModel
    .findOneAndUpdate(
      { _id: post._id, authorId: post.authorId, 'images._id': imageOid },
      { $pull: { images: { _id: imageOid } } },
      { returnDocument: 'before' },
    )
    .lean<Post>()
    .exec();

  if (!before) {
    throw new NotFoundException('Image not found');
  }

  const removed = before.images.find((image) => image._id.equals(imageOid));
  if (removed) {
    await this.images.remove(removed.filename);
  }

  return {
    message: 'Image removed',
    images: toImageViews(
      before.images.filter((image) => !image._id.equals(imageOid)),
    ),
  };
}

/** Your own post, including drafts; hidden posts follow GEN-10. */
private async findOwnPost(id: string, user: AuthUser) {
  if (!isValidObjectId(id)) {
    throw new NotFoundException('Post not found');
  }

  const post = await this.postModel
    .findOne({
      $and: [
        { _id: id, authorId: new Types.ObjectId(user.userId) },
        visibleTo('post', user),
      ],
    })
    .select('_id authorId')
    .lean<Pick<Post, '_id' | 'authorId'>>()
    .exec();

  if (!post) {
    throw new NotFoundException('Post not found');
  }

  return post;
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
