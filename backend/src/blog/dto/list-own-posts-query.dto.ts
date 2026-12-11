import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';

import { PaginationQueryDto } from '../../common/pagination-query.dto';
import { POST_STATUSES } from '../schemas/post.schema';
import type { PostStatus } from '../schemas/post.schema';

export class ListOwnPostsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: POST_STATUSES })
  @IsOptional()
  @IsIn(POST_STATUSES)
  status?: PostStatus;
}
