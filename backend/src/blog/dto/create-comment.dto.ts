import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

import { MAX_COMMENT_LENGTH } from '../schemas/comment.schema';

/** BLG-05: POST /api/posts/:id/comments */
export class CreateCommentDto {
  @ApiProperty({ maxLength: MAX_COMMENT_LENGTH, example: 'Great tips, thanks!' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'Comment cannot be empty' })
  @MaxLength(MAX_COMMENT_LENGTH, {
    message: `Comment must be at most ${MAX_COMMENT_LENGTH} characters`,
  })
  body: string;
}
