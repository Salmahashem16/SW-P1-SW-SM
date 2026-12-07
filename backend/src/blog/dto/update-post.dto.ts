import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

import {
  MAX_TAG_LENGTH,
  MAX_TAGS_PER_POST,
  MAX_TITLE_LENGTH,
  POST_STATUSES,
} from '../schemas/post.schema';
import { normaliseTags } from './create-post.dto';

import type { PostStatus } from '../schemas/post.schema';

export class UpdatePostDto {
  @ApiPropertyOptional({ maxLength: MAX_TITLE_LENGTH })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(MAX_TITLE_LENGTH)
  title?: string;

  @ApiPropertyOptional()
  @ValidateIf((_, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty()
  body?: string;

  @ApiPropertyOptional({ enum: POST_STATUSES })
  @ValidateIf((_, value) => value !== undefined)
  @IsIn(POST_STATUSES)
  status?: PostStatus;

  /**
   * BLG-08: replaces the post's tags. Same rules as on create: up to 5,
   * max 30 characters each, stored trimmed, lower-case and de-duplicated.
   * Send [] to remove all tags.
   */
  @ApiPropertyOptional({
    type: [String],
    maxItems: MAX_TAGS_PER_POST,
    example: ['egypt', 'food'],
    description: `Replaces all tags. Up to ${MAX_TAGS_PER_POST}, max ${MAX_TAG_LENGTH} characters each; [] removes them (BLG-08)`,
  })
  @ValidateIf((_, value) => value !== undefined)
  @Transform(normaliseTags)
  @IsArray()
  @ArrayMaxSize(MAX_TAGS_PER_POST, {
    message: `A post can have at most ${MAX_TAGS_PER_POST} tags`,
  })
  @IsString({ each: true })
  @MaxLength(MAX_TAG_LENGTH, {
    each: true,
    message: `Each tag must be at most ${MAX_TAG_LENGTH} characters`,
  })
  tags?: string[];
}