import { Module } from '@nestjs/common';

import { ReferenceController } from './reference.controller';

/** Read-only countries, cities and attractions (GEN-12) for the itinerary pages. */
@Module({ controllers: [ReferenceController] })
export class ReferenceModule {}
