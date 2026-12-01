import common from '../utils/common.js';

/**
 * Generic, reusable Joi validation middleware.
 * Usage:
 *   router.post('/', validate(createOrderSchema, 'body'), controller.create);
 *   router.get('/:id', validate(idParamSchema, 'params'), controller.getById);
 *   router.get('/', validate(listQuerySchema, 'query'), controller.list);
 */
const validate = (schema, property = 'body') => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[property] ?? {}, {
      abortEarly: false, // collect all validation errors, not just the first
      stripUnknown: true, // drop fields not defined in the schema
      // Plain, readable messages ("Name is required") instead of Joi wrapping
      // the label in quotes.
      errors: { wrap: { label: false } }
    });

    if (error) {
      const errors = error.details.map((detail) => ({
        // The exact dotted/indexed path (e.g. "items.0.price") so the
        // frontend can pinpoint the field, even inside an array.
        field: detail.path.join('.'),
        message: detail.message.replace(/"/g, '')
      }));

      return common.sendError(res, 400, 'Validation failed', errors);
    }

    if (property === 'query') {
      // Express 5 makes req.query a getter-only property, so a plain
      // `req.query = value` is silently ignored. An own property on this
      // request shadows that getter.
      Object.defineProperty(req, 'query', { value, writable: true, enumerable: true, configurable: true });
    } else {
      req[property] = value;
    }
    next();
  };
};

export default validate;
