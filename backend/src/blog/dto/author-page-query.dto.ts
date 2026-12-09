import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';

import { PaginationQueryDto } from '../../common/pagination-query.dto';

/**
 * BLG-12: GET /api/authors/:id. `page`/`limit` page through the author's
 * posts; `itineraryPage` through their public itineraries (10 per page).
 */
export class AuthorPageQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  itineraryPage?: number = 1;
}
