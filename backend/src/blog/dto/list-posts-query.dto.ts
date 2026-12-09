import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../common/pagination-query.dto';
import { MAX_TAG_LENGTH } from '../schemas/post.schema';

/** BLG-09: longest keyword accepted. */
export const MAX_SEARCH_LENGTH = 100;

/** BLG-02 / BLG-09: GET /api/posts?page=&limit=&tag=&q= */
export class ListPostsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Only posts with this tag' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MaxLength(MAX_TAG_LENGTH)
  tag?: string;

  /**
   * BLG-09: keyword matched against the title, tags and author name. With
   * a keyword, results are ordered by interaction score (likes + comments),
   * newest first on ties.
   */
  @ApiPropertyOptional({
    description:
      'Search title, tags or author name. Results sorted by likes + comments (BLG-09)',
    maxLength: MAX_SEARCH_LENGTH,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(MAX_SEARCH_LENGTH)
  q?: string;
}
