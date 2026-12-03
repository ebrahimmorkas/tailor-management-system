import Joi from 'joi';
import { RECORD_IMAGES_HARD_MAX } from '../../../models/common/recordImages.js';

// Shared Joi piece for records with images (services/common/recordImagesService.js).

// One entry: an existing image's encoded id, or "new:<n>" (the n-th file sent).
const IMAGE_TOKEN_PATTERN = /^(?:new:\d{1,2}|[A-Za-z0-9_-]{16,128})$/;
// Longest JSON text even looked at: every entry at full length, plus quotes and commas.
const IMAGE_ORDER_MAX_LENGTH = RECORD_IMAGES_HARD_MAX * 132 + 2;

const tokenListSchema = Joi.array()
    .items(Joi.string().pattern(IMAGE_TOKEN_PATTERN))
    .max(RECORD_IMAGES_HARD_MAX)
    .unique();

/**
 * Optional imageOrder: the record's final image list, in order, as a JSON
 * array of strings - it arrives as text in a multipart form, e.g.
 *   '["<encodedImageId>", "new:0", "new:1"]'   ('[]' = no images)
 * Missing / empty = keep the current images and add the new ones after them.
 * Validated value: the array.
 */
export const imageOrderField = Joi.string()
    .max(IMAGE_ORDER_MAX_LENGTH)
    .empty('')
    .custom((value, helpers) => {
        let parsed;
        try {
            parsed = JSON.parse(value);
        } catch {
            return helpers.error('imageOrder.json');
        }
        const { error, value: tokens } = tokenListSchema.validate(parsed);
        if (error) {
            const type = error.details[0].type;
            if (type === 'array.max') return helpers.error('imageOrder.max');
            if (type === 'array.unique') return helpers.error('imageOrder.unique');
            return helpers.error('imageOrder.invalid');
        }
        return tokens;
    })
    .label('Image order')
    .messages({
        'string.base': '{{#label}} is invalid.',
        'string.max': '{{#label}} is invalid.',
        'imageOrder.json': '{{#label}} is invalid.',
        'imageOrder.invalid': '{{#label}} is invalid.',
        'imageOrder.unique': '{{#label}} lists an image twice.',
        'imageOrder.max': `A record can have at most ${RECORD_IMAGES_HARD_MAX} images.`
    });
