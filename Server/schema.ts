import { makeExecutableSchema } from '@graphql-tools/schema';
import { isObjectType, print } from 'graphql';

import * as federation from './federation.js';
import * as scalars from './modules/resolver.js';
import * as asset from './modules/asset/resolver.js';
import * as contact from './modules/contact/resolver.js';
import * as imageAgent from './modules/image-agent/resolver.js';
import * as kineticLight from './modules/kinetic-light/resolver.js';
import * as mentorship from './modules/mentorship/resolver.js';
import * as portfolio from './modules/portfolio/resolver.js';
import * as taxonSearch from './modules/taxon-search/resolver.js';
import * as taxonVisual from './modules/taxon-visual/resolver.js';
import * as treeOfLife from './modules/tree-of-life/resolver.js';
import { typeDefs } from './type-defs.js';

const ROOT_RESOLVERS = {
  Query: 'resolve',
  Mutation: 'resolve',
  Subscription: 'subscribe',
} as const;

const subgraph = federation.subgraph(print(typeDefs));

export const schema = makeExecutableSchema({
  typeDefs: [typeDefs, subgraph.typeDefs],
  resolvers: [
    scalars.resolvers,
    asset.resolvers,
    contact.resolvers,
    imageAgent.resolvers,
    kineticLight.resolvers,
    mentorship.resolvers,
    portfolio.resolvers,
    taxonSearch.resolvers,
    taxonVisual.resolvers,
    treeOfLife.resolvers,
    subgraph.resolvers,
  ],
});

const unresolved = Object.entries(ROOT_RESOLVERS).flatMap(([name, key]) => {
  const type = schema.getType(name);

  if (!isObjectType(type)) {
    return [];
  }

  return Object.values(type.getFields())
    .filter((field) => {
      return !field[key];
    })
    .map((field) => {
      return `${name}.${field.name}`;
    });
});

if (unresolved.length > 0) {
  throw new Error(`No resolver for ${unresolved.join(', ')}`);
}
