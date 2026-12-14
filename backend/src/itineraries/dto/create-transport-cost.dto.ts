import { IsIn, IsInt, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Min } from 'class-validator';

export const TRANSPORT_MODES = ['flight', 'train', 'bus', 'car', 'ferry', 'other'] as const;

export class CreateTransportCostDto {
  @IsString() @IsNotEmpty()
  fromCityId: string;
  @IsString() @IsNotEmpty()
  toCityId: string;
  @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(0)
  amount: number;
  @IsString() @Matches(/^[A-Z]{3}$/)
  currency: string;
  @IsOptional() @IsString()
  description?: string;
  /** ITN-16: mode of transport. */
  @IsOptional() @IsIn([...TRANSPORT_MODES])
  mode?: string;
  /** ITN-16: day number the trip happens on. */
  @IsOptional() @IsInt() @Min(1)
  dayNumber?: number;
}
