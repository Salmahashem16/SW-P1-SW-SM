import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';

import {
  MAX_TITLE_LENGTH,
  POST_STATUSES,
} from '../schemas/post.schema';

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
}