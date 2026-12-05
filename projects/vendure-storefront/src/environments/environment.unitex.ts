// Unitex build (angular.json "unitex" configuration). The Shop API is answered in the browser
// (src/unitex/), so apiHost is only used for the home page's hero picture, from Vendure's demo.
export const environment = {
    production: true,
    apiHost: 'https://readonlydemo.vendure.io',
    apiPort: 443,
    shopApiPath: 'shop-api',
    baseHref: '/Unitex/shop/',
    tokenMethod: 'bearer',
};
