// Single source of truth for media storage (images, videos, files).
//
// Which provider an upload goes to, and whose account, is decided by
// services/storageCredentialsService.js (resolveUploadTarget). Every stored
// file is recorded in the StorageAsset collection.

// What kind of upload it is. Each area has its own provider choice
// (CompanyMaster.imageService / videoService / fileService), its own allowed
// formats (WebsiteMaster.allowedImagesFormat / ...) and its own credentials.
export const STORAGE_AREAS = Object.freeze({
    IMAGE: 'image',
    VIDEO: 'video',
    FILE: 'file'
});

export const VALID_STORAGE_AREAS = Object.freeze(Object.values(STORAGE_AREAS));

export const STORAGE_PROVIDERS = Object.freeze({
    CLOUDINARY: 'cloudinary',
    AWS: 'aws',
    R2: 'r2',
    IMAGEKIT: 'imagekit',
    LOCAL: 'local'
});

export const VALID_STORAGE_PROVIDERS = Object.freeze(Object.values(STORAGE_PROVIDERS));

// Providers that need an account. 'local' is this server's own disk.
export const CREDENTIAL_PROVIDERS = Object.freeze([
    STORAGE_PROVIDERS.CLOUDINARY,
    STORAGE_PROVIDERS.AWS,
    STORAGE_PROVIDERS.R2,
    STORAGE_PROVIDERS.IMAGEKIT
]);

// Per provider: every field a complete account needs, which of them are
// encrypted at rest (common.encryptSecret), and optional extras. The
// unencrypted ones are not secret (they already appear in every public file
// URL) and stay readable so a file can be matched back to its account
// (buildStorageAccountId).
export const PROVIDER_CREDENTIAL_FIELDS = Object.freeze({
    [STORAGE_PROVIDERS.CLOUDINARY]: {
        required: ['cloudName', 'apiKey', 'apiSecret'],
        encrypted: ['apiKey', 'apiSecret'],
        optional: []
    },
    [STORAGE_PROVIDERS.AWS]: {
        required: ['accessKeyId', 'secretAccessKey', 'region', 'bucket'],
        encrypted: ['accessKeyId', 'secretAccessKey'],
        optional: []
    },
    [STORAGE_PROVIDERS.R2]: {
        required: ['accountId', 'accessKeyId', 'secretAccessKey', 'bucket', 'publicUrl'],
        encrypted: ['accessKeyId', 'secretAccessKey'],
        // Defaults to https://<accountId>.r2.cloudflarestorage.com when unset.
        optional: ['endpoint']
    },
    // Server-side uploads need only the private key (the public key is for
    // browser uploads, which this app never does).
    [STORAGE_PROVIDERS.IMAGEKIT]: {
        required: ['urlEndpoint', 'privateKey'],
        encrypted: ['privateKey'],
        optional: []
    }
});

// Saved next to every account for the platform owner's own reference. Never
// passed to a provider.
export const ACCOUNT_REFERENCE_FIELDS = Object.freeze(['accountEmail', 'notes']);
export const ACCOUNT_NOTES_MAX_LENGTH = 500;

// Names shown in messages.
export const PROVIDER_LABELS = Object.freeze({
    [STORAGE_PROVIDERS.CLOUDINARY]: 'Cloudinary',
    [STORAGE_PROVIDERS.AWS]: 'Amazon S3',
    [STORAGE_PROVIDERS.R2]: 'Cloudflare R2',
    [STORAGE_PROVIDERS.IMAGEKIT]: 'ImageKit',
    [STORAGE_PROVIDERS.LOCAL]: 'Local storage'
});

// The formats each area can support at all, with the MIME type the file's
// real content (magic bytes, see file-type) must have for that extension.
// WebsiteMaster.allowed<Area>Format may only list extensions from here.
//   null = a plain-text format with no magic bytes: the content is checked to
//          be text instead (see mediaUploadService.isPlainText).
// doc / xls / ppt are all OLE compound files, which file-type reports as
// application/x-cfb.
export const SUPPORTED_FORMATS = Object.freeze({
    [STORAGE_AREAS.IMAGE]: Object.freeze({
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        webp: 'image/webp',
        gif: 'image/gif',
        avif: 'image/avif'
    }),
    [STORAGE_AREAS.VIDEO]: Object.freeze({
        mp4: 'video/mp4',
        m4v: 'video/x-m4v',
        mov: 'video/quicktime',
        webm: 'video/webm',
        mkv: 'video/matroska',
        avi: 'video/vnd.avi'
    }),
    [STORAGE_AREAS.FILE]: Object.freeze({
        pdf: 'application/pdf',
        doc: 'application/x-cfb',
        xls: 'application/x-cfb',
        ppt: 'application/x-cfb',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        csv: null,
        txt: null
    })
});

// The Content-Type each extension is stored and served with.
export const CONTENT_TYPES = Object.freeze({
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    avif: 'image/avif',
    mp4: 'video/mp4',
    m4v: 'video/x-m4v',
    mov: 'video/quicktime',
    webm: 'video/webm',
    mkv: 'video/x-matroska',
    avi: 'video/x-msvideo',
    pdf: 'application/pdf',
    doc: 'application/msword',
    xls: 'application/vnd.ms-excel',
    ppt: 'application/vnd.ms-powerpoint',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    csv: 'text/csv',
    txt: 'text/plain'
});

// Defaults for WebsiteMaster.allowed<Area>Format.
export const DEFAULT_ALLOWED_FORMATS = Object.freeze({
    [STORAGE_AREAS.IMAGE]: Object.freeze(['jpg', 'jpeg', 'png', 'webp']),
    [STORAGE_AREAS.VIDEO]: Object.freeze(['mp4', 'webm', 'mov']),
    [STORAGE_AREAS.FILE]: Object.freeze(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv'])
});

// Per area: where its settings live on WebsiteMaster / CompanyMaster, and
// how the upload is held while it is checked:
//   memory - small enough to keep in RAM (images must be in memory anyway
//            for the lossless optimisation)
//   disk   - streamed to a temp file and from there to the provider, so a
//            large video never sits whole in RAM
export const AREA_CONFIG = Object.freeze({
    [STORAGE_AREAS.IMAGE]: Object.freeze({
        label: 'image',
        vendorService: 'imageService',
        mainService: 'mainImageService',
        enforce: 'enforceMainImageService',
        allowedFormats: 'allowedImagesFormat',
        holdIn: 'memory'
    }),
    [STORAGE_AREAS.VIDEO]: Object.freeze({
        label: 'video',
        vendorService: 'videoService',
        mainService: 'mainVideoService',
        enforce: 'enforceMainVideoService',
        allowedFormats: 'allowedVideosFormat',
        holdIn: 'disk'
    }),
    [STORAGE_AREAS.FILE]: Object.freeze({
        label: 'file',
        vendorService: 'fileService',
        mainService: 'mainFileService',
        enforce: 'enforceMainFileService',
        allowedFormats: 'allowedFilesFormat',
        holdIn: 'memory'
    })
});

// The largest file one request may carry when a vendor's CompanyMaster size
// limit is "no limit" (null - only for fields in OPEN_LIMIT_FIELDS,
// utils/uploadRules.js). A safety ceiling, not a plan limit: images and files
// are held in RAM while they are checked, so "unlimited" can never mean an
// unbounded upload.
export const UNLIMITED_SIZE_CEILING_MB = Object.freeze({
    [STORAGE_AREAS.IMAGE]: 25,
    [STORAGE_AREAS.VIDEO]: 500,
    [STORAGE_AREAS.FILE]: 25
});

// Whose account an upload went to.
export const CREDENTIAL_SOURCES = Object.freeze({
    VENDOR: 'vendor',
    PLATFORM: 'platform'
});

// The calling module's name becomes a folder in every provider: lowercase
// letters, digits and hyphens only (e.g. 'embroidery', 'company-logo').
export const MODULE_NAME_PATTERN = /^[a-z][a-z0-9-]{1,49}$/;

// Longest original file name kept on a StorageAsset (for display only - it
// never appears in a storage path).
export const ORIGINAL_NAME_MAX_LENGTH = 255;
