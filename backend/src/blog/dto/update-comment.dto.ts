import { CreateCommentDto } from './create-comment.dto';

/**
 * BLG-07: PATCH /api/comments/:id. Same rules as a new comment (BLG-05):
 * non-empty after trimming, at most 500 characters.
 */
export class UpdateCommentDto extends CreateCommentDto {}
