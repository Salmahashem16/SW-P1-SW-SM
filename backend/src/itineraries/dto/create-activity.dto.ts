import { IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Min, ValidateIf } from 'class-validator';

export class CreateActivityDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  attractionId?: string;

  /** ITN-10: optional time, HH:MM. */
  /** An empty string clears the time. */
  @IsOptional()
  @ValidateIf((o: CreateActivityDto) => o.time !== '')
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: 'time must be HH:MM (24-hour)' })
  time?: string;

  /** ITN-10: optional cost, counted under Activities (ITN-14). */
  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0, { message: 'cost must not be negative' })
  cost?: number;

  /** Currency of the cost; required when a cost is given. */
  @ValidateIf((o: CreateActivityDto) => o.cost !== undefined && o.cost !== null)
  @IsString()
  @Matches(/^[A-Z]{3}$/, { message: 'costCurrency must be a three-letter code, e.g. EGP' })
  costCurrency?: string;
}
