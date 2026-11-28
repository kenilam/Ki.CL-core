import { readMentorship } from './read.js';

const resolvers = {
  Query: {
    mentorship: async () => {
      const copy = await readMentorship();

      if (!copy?.reviews || !copy.fetchedAt) {
        return null;
      }

      return {
        reviews: copy.reviews,
        quotes: copy.quotes,
        sessions: copy.sessions,
        fetchedAt: copy.fetchedAt,
      };
    },
  },
};

export { resolvers };
