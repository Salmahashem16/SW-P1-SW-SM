import { Controller, Get, Query } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Connection } from 'mongoose';

/**
 * GEN-12 reference data, read-only. The seed script
 * (scripts/seed-reference-data-fixed.mjs) imports Countries.csv, Cities.csv
 * and Attractions.csv into these collections; itineraries pick their
 * countries (ITN-01), day cities (ITN-05) and attractions (ITN-10) from here.
 */
@ApiTags('Reference data')
@Controller('reference')
export class ReferenceController {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  @Get('countries')
  @ApiOperation({ summary: 'Predefined countries (code, name)' })
  async countries() {
    const rows = await this.connection
      .collection('countries')
      .find({}, { projection: { _id: 0, code: 1, name: 1 } })
      .sort({ name: 1 })
      .toArray();
    return rows.map((r) => ({ code: String(r.code), name: String(r.name) }));
  }

  @Get('cities')
  @ApiOperation({ summary: 'Predefined cities shared with hotels and airports' })
  @ApiQuery({ name: 'country', required: false, description: 'Country code, e.g. EG' })
  async cities(@Query('country') country?: string) {
    const filter = country?.trim() ? { country_code: country.trim().toUpperCase() } : {};
    const rows = await this.connection
      .collection('cities')
      .find(filter, { projection: { _id: 0, city_id: 1, name: 1, country_code: 1 } })
      .sort({ name: 1 })
      .toArray();
    return rows.map((r) => ({ id: String(r.city_id), name: String(r.name), countryCode: String(r.country_code) }));
  }

  @Get('attractions')
  @ApiOperation({ summary: 'Predefined attractions, optionally for one city' })
  @ApiQuery({ name: 'city', required: false, description: 'City id, e.g. cairo' })
  async attractions(@Query('city') city?: string) {
    const filter = city?.trim() ? { city_id: city.trim() } : {};
    const rows = await this.connection
      .collection('attractions')
      .find(filter, { projection: { _id: 0, attraction_id: 1, name: 1, city_id: 1 } })
      .sort({ name: 1 })
      .toArray();
    return rows.map((r) => ({ id: String(r.attraction_id), name: String(r.name), cityId: String(r.city_id) }));
  }
}
