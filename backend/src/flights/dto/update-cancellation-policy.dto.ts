import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNumber,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

/** FLT-09: one cancellation tier. */
export class CancellationTierDto {
  @ApiProperty({ example: 7, description: 'Days before departure (integer, 0 or more)' })
  @IsInt()
  @Min(0)
  daysBeforeDeparture!: number;

  @ApiProperty({ example: 100, description: 'Refund percentage, 0 to 100' })
  @IsNumber()
  @Min(0)
  @Max(100)
  refundPercentage!: number;
}

/**
 * FLT-09: replace the airline's cancellation tiers. Each threshold must be
 * unique; the refund uses the tier with the highest threshold not exceeding
 * the days remaining, or 0% when none applies.
 */
export class UpdateCancellationPolicyDto {
  @ApiProperty({
    type: [CancellationTierDto],
    example: [
      { daysBeforeDeparture: 7, refundPercentage: 100 },
      { daysBeforeDeparture: 3, refundPercentage: 50 },
      { daysBeforeDeparture: 1, refundPercentage: 20 },
    ],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => CancellationTierDto)
  tiers!: CancellationTierDto[];
}
