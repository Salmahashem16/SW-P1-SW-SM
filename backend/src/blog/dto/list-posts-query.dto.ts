import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../common/pagination-query.dto';
import { MAX_TAG_LENGTH } from '../schemas/post.schema';

/** BLG-02: GET /api/posts?page=&limit=&tag= */
export class ListPostsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Only posts with this tag' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MaxLength(MAX_TAG_LENGTH)
  tag?: string;
}
