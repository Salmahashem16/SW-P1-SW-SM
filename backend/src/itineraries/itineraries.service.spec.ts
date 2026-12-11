import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { ItinerariesService } from './itineraries.service';

describe('ItinerariesService', () => {
  let service: ItinerariesService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ItinerariesService,
        {
          provide: getModelToken('Itinerary'),
          useValue: {},
        },
      ],
    })
      .useMocker((token) => {
        if (
          typeof token === 'function' &&
          token.name === 'FxRatesService'
        ) {
          return {};
        }
        return undefined;
      })
      .compile();

    service = module.get<ItinerariesService>(
      ItinerariesService,
    );
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});