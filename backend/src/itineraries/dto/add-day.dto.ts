import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class AddDayDto {
  @IsString()
  @IsNotEmpty()
  cityId: string;

  /** ITN-05: notes for the day. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
