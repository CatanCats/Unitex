// Unitex: the drivers for the "unitex" build (see project.json): the demo's own in-memory drivers
// (cart, checkout, navigation…), with the product backend answered from Unitex's product finder.
import { makeEnvironmentProviders } from '@angular/core';

import { DaffInMemoryBackendProductService } from '@daffodil/product/driver/in-memory';

import { provideDemoDrivers as provideInMemoryDemoDrivers } from './in-memory.providers';
import { UnitexInMemoryBackendProductService } from './unitex/product.backend';

export const provideDemoDrivers = () => [
  ...provideInMemoryDemoDrivers(),
  makeEnvironmentProviders([
    { provide: DaffInMemoryBackendProductService, useClass: UnitexInMemoryBackendProductService },
  ]),
];
