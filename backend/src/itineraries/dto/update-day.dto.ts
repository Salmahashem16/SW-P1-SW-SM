import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateDayDto {
  /** ITN-09: a day always has a city, so it can be changed but not cleared. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  cityId?: string;

  /** ITN-05: notes for the day. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
