import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import {
  MAX_TAG_LENGTH,
  MAX_TAGS_PER_POST,
  MAX_TITLE_LENGTH,
  POST_STATUSES,
} from '../schemas/post.schema';
import type { PostStatus } from '../schemas/post.schema';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Tags arrive as a JSON array, or in multipart/form-data as one
 * comma-separated string or a repeated "tags" field. Normalise to a
 * trimmed, lower-case, de-duplicated array.
 */
export function normaliseTags({ value }: { value: unknown }): unknown {
  if (value === undefined || value === null || value === '') {
    return [];
  }

  const raw = Array.isArray(value) ? value : String(value).split(',');
  if (!raw.every((tag) => typeof tag === 'string')) {
    return value; // let IsString report the error
  }

  const tags = raw
    .map((tag: string) => tag.trim().toLowerCase())
    .filter((tag) => tag.length > 0);

  return [...new Set(tags)];
}

/** BLG-01: POST /api/posts (JSON, or multipart/form-data with images). */
export class CreatePostDto {
  @ApiProperty({ maxLength: MAX_TITLE_LENGTH, example: 'Three days in Cairo' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Title is required' })
  @MaxLength(MAX_TITLE_LENGTH)
  title: string;

  @ApiProperty({ example: 'We started at the Egyptian Museum...' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Body is required' })
  body: string;

  @ApiPropertyOptional({
    type: [String],
    maxItems: MAX_TAGS_PER_POST,
    example: ['egypt', 'museums'],
    description: `Up to ${MAX_TAGS_PER_POST} tags, max ${MAX_TAG_LENGTH} characters each (BLG-08)`,
  })
  @IsOptional()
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

  @ApiPropertyOptional({ enum: POST_STATUSES, default: 'draft' })
  @IsOptional()
  @IsIn(POST_STATUSES, { message: 'Status must be draft or published' })
  status?: PostStatus;

  /**
   * Images are read from the multipart "images" file field by the
   * controller, never from this property. It is declared only so Swagger
   * shows a file picker, and so a placeholder value in a JSON body (which
   * Swagger's example adds) is ignored instead of rejected.
   */
  @ApiPropertyOptional({
    type: 'array',
    items: { type: 'string', format: 'binary' },
    description:
      'Optional, multipart/form-data only. JPG or PNG, max 5 MB each, max 5 (GEN-08)',
  })
  @Allow()
  images?: unknown;
}
