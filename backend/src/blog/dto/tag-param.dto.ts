import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

import { MAX_TAG_LENGTH } from '../schemas/post.schema';

/** BLG-08: /api/tags/:tag/posts. Tags are stored lower-case. */
export class TagParamDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TAG_LENGTH, {
    message: `A tag is at most ${MAX_TAG_LENGTH} characters`,
  })
  tag!: string;
}
