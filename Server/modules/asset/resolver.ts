import type { Context } from '@/Server/context/index.js';

const resolvers = {
  Query: {
    asset: async (_: unknown, args: { id: string }, context: Context) => {
      const id = args.id?.trim();
      if (!id) {
        return null;
      }
      return context.loaders.asset.byId.load(id);
    },
  },

  Asset: {
    id: (parent: { _id?: { toString(): string }; id?: string }) => {
      return parent.id ?? (parent._id ? String(parent._id) : '');
    },
  },
};

export { resolvers };
