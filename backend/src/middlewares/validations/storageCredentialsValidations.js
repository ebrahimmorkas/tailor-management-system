import Joi from 'joi';
import { ACCOUNT_NOTES_MAX_LENGTH } from '../../constants/storageConstants.js';

// Validates the PLAIN-TEXT storage accounts given to
// scripts/manageVendorStorageCredentials.js (there is no API for this -
// CompanyMaster is written by the platform owner only). Run with
// abortEarly: false and WITHOUT stripUnknown, so a mistyped key is reported
// instead of being silently dropped.
//
// Shape - every area and provider is optional, but a provider that is given
// must be complete, including accountEmail:
//   {
//     "image": { "cloudinary": {...}, "aws": {...}, "r2": {...}, "imagekit": {...} },
//     "video": { ... },
//     "file":  { ... }
//   }

// Characters that never belong in a credential: control characters and spaces.
const noControlCharacters = /^[^\u0000- \u007F]+$/;

// Cloudinary "cloud name": lowercase letters, digits, - and _.
const cloudName = Joi.string().trim().lowercase().min(1).max(100).pattern(/^[a-z0-9_-]+$/).messages({
    'string.pattern.base': 'cloudName may only contain lowercase letters, digits, hyphens and underscores'
});
// Cloudinary API keys are numeric.
const cloudinaryApiKey = Joi.string().trim().min(6).max(32).pattern(/^\d+$/).messages({
    'string.pattern.base': 'apiKey must contain digits only'
});
const cloudinaryApiSecret = Joi.string().trim().min(10).max(128).pattern(/^[A-Za-z0-9_-]+$/).messages({
    'string.pattern.base': 'apiSecret may only contain letters, digits, hyphens and underscores'
});

// S3-style access keys (AWS and R2).
const accessKeyId = Joi.string().trim().min(16).max(128).pattern(/^[A-Za-z0-9]+$/).messages({
    'string.pattern.base': 'accessKeyId may only contain letters and digits'
});
const secretAccessKey = Joi.string().trim().min(20).max(256).pattern(/^[A-Za-z0-9/+=_-]+$/).messages({
    'string.pattern.base': 'secretAccessKey contains characters a secret access key cannot have'
});

// Bucket naming rules: 3-63 chars, lowercase letters / digits / dots /
// hyphens, starts and ends with a letter or digit, no "..", not an IP address.
const bucket = Joi.string().trim().min(3).max(63)
    .pattern(/^[a-z0-9][a-z0-9.-]*[a-z0-9]$/, 'bucket')
    .pattern(/\.\./, { name: 'doubleDot', invert: true })
    .pattern(/^\d{1,3}(\.\d{1,3}){3}$/, { name: 'ipAddress', invert: true })
    .messages({
        'string.pattern.name': 'bucket must be a valid bucket name (3-63 lowercase letters, digits, dots or hyphens)',
        'string.pattern.invert.name': 'bucket must be a valid bucket name (no "..", not an IP address)'
    });

// e.g. ap-south-1, us-east-1, us-gov-west-1
const awsRegion = Joi.string().trim().lowercase().pattern(/^[a-z]{2}(-gov)?-[a-z]+-\d{1,2}$/).messages({
    'string.pattern.base': 'region must be a valid AWS region, e.g. ap-south-1'
});

// Cloudflare account ids are 32 hex characters.
const r2AccountId = Joi.string().trim().lowercase().pattern(/^[a-f0-9]{32}$/).messages({
    'string.pattern.base': 'accountId must be the 32-character Cloudflare account id'
});

// ImageKit private API key (Developer options), e.g. "private_AbC...=".
const imagekitPrivateKey = Joi.string().trim().min(16).max(256).pattern(/^private_[A-Za-z0-9+/=_-]+$/).messages({
    'string.pattern.base': 'privateKey must be the ImageKit private API key (it starts with "private_")'
});

// Base URLs: https only, no credentials / query / fragment, stored without a
// trailing slash (keys are appended as "/<key>").
const httpsBaseUrl = Joi.string().trim().max(500)
    .uri({ scheme: ['https'] })
    .pattern(noControlCharacters)
    .pattern(/^https:\/\/[^@?#]+$/, 'base URL')
    .replace(/\/+$/, '')
    .messages({
        'string.uriCustomScheme': '{#label} must be an https:// URL',
        'string.pattern.name': '{#label} must be a plain https:// address, with no user name, query string or fragment'
    });

// Reference only - the email the provider account was created with.
const accountEmail = Joi.string().trim().lowercase().max(254)
    .email({ minDomainSegments: 2, tlds: { allow: true } })
    .messages({
        'string.email': 'accountEmail must be the email address the provider account was created with',
        'any.required': 'accountEmail is required - the email address the provider account was created with'
    });
// Free text (plan, who created it, ...). No control characters except newline / tab.
const notes = Joi.string().trim().allow('').max(ACCOUNT_NOTES_MAX_LENGTH)
    .pattern(/^[^\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]*$/)
    .messages({ 'string.pattern.base': 'notes may not contain control characters' });

const accountReference = {
    accountEmail: accountEmail.required(),
    notes
};

const cloudinaryAccountSchema = Joi.object({
    ...accountReference,
    cloudName: cloudName.required(),
    apiKey: cloudinaryApiKey.required(),
    apiSecret: cloudinaryApiSecret.required()
});

const awsAccountSchema = Joi.object({
    ...accountReference,
    accessKeyId: accessKeyId.required(),
    secretAccessKey: secretAccessKey.required(),
    region: awsRegion.required(),
    bucket: bucket.required()
});

const r2AccountSchema = Joi.object({
    ...accountReference,
    accountId: r2AccountId.required(),
    accessKeyId: accessKeyId.required(),
    secretAccessKey: secretAccessKey.required(),
    bucket: bucket.required(),
    // Defaults to https://<accountId>.r2.cloudflarestorage.com.
    endpoint: httpsBaseUrl.label('endpoint'),
    // The public (custom or r2.dev) domain files are served from.
    publicUrl: httpsBaseUrl.label('publicUrl').required()
});

const imagekitAccountSchema = Joi.object({
    ...accountReference,
    // https://ik.imagekit.io/<imagekitId>, or a custom domain added in ImageKit.
    urlEndpoint: httpsBaseUrl.label('urlEndpoint').required(),
    privateKey: imagekitPrivateKey.required(),
    // Only needed for browser uploads, which this app never does.
    publicKey: Joi.any().forbidden().messages({
        'any.unknown': 'publicKey is not needed - server uploads use only urlEndpoint and privateKey'
    })
});

const areaAccountsSchema = Joi.object({
    cloudinary: cloudinaryAccountSchema,
    aws: awsAccountSchema,
    r2: r2AccountSchema,
    imagekit: imagekitAccountSchema
}).min(1).messages({
    'object.min': '{#label} must contain at least one provider (cloudinary, aws, r2 or imagekit)'
});

export const storageCredentialsSchema = Joi.object({
    image: areaAccountsSchema,
    video: areaAccountsSchema,
    file: areaAccountsSchema
}).min(1).required().messages({
    'object.min': 'Storage credentials must contain at least one area (image, video or file)'
});
