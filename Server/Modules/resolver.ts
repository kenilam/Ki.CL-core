import {
  DateTimeResolver,
  EmailAddressResolver,
  UUIDResolver,
  JWTResolver,
  JSONObjectResolver,
  URLResolver,
  NonEmptyStringResolver,
} from 'graphql-scalars';

const resolvers = {
  DateTime: DateTimeResolver,
  EmailAddress: EmailAddressResolver,
  UUID: UUIDResolver,
  JWT: JWTResolver,
  JSONObject: JSONObjectResolver,
  URL: URLResolver,
  NonEmptyString: NonEmptyStringResolver,
};

export { resolvers };
