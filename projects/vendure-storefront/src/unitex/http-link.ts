// Unitex: stands in for apollo-angular/http (see tsconfig.unitex.json), so the storefront's own Apollo setup
// (src/app/core/apollo-client-provider.ts, unchanged) talks to Vendure's Shop API schema answered in the
// browser by shop-api.ts, from the products Unitex's product finder found, instead of to a Vendure server.
import { Injectable } from '@angular/core';
import { ApolloLink, Observable } from '@apollo/client/core';
import { execute } from 'graphql';

import { shopSchema } from './shop-api';

export type Options = { uri?: string; withCredentials?: boolean; [key: string]: unknown };

@Injectable({ providedIn: 'root' })
export class HttpLink {
    create(_options: Options): ApolloLink {
        return new ApolloLink(operation => new Observable(observer => {
            operation.setContext({ response: { headers: { get: () => null } } });
            Promise.resolve(execute({
                schema: shopSchema,
                document: operation.query,
                variableValues: operation.variables,
                operationName: operation.operationName,
            })).then(result => {
                observer.next(result as any);
                observer.complete();
            }, err => observer.error(err));
        }));
    }
}
