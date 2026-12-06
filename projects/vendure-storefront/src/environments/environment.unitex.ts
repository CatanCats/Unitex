// Unitex build (angular.json "unitex" configuration). The Shop API is answered in the browser
// (src/unitex/). apiHost is only used for the home page's hero picture (Vendure's demo server): left empty, so
// nothing is fetched from another site; Unitex hides that hero (bridge.js).
export const environment = {
    production: true,
    apiHost: '',
    apiPort: 443,
    shopApiPath: 'shop-api',
    baseHref: '/Unitex/shop/',
    tokenMethod: 'bearer',
};
