'use strict';
/**
 * validate(schema, 'body' | 'query')  -> parses with zod and stores the CLEAN result in req.valid.body / req.valid.query.
 * Controllers only ever read req.valid.*, never the raw req.body, so unvalidated data can't sneak in.
 * zod also rejects wrong types, which is what stops NoSQL injection like {"email": {"$gt": ""}}.
 */
const validate = (schema, source = 'body') => (req, res, next) => {
  const input = source === 'body' ? req.body ?? {} : req[source];
  const result = schema.safeParse(input);
  if (!result.success) return next(result.error);
  req.valid = req.valid || {};
  req.valid[source] = result.data;
  return next();
};

module.exports = validate;
