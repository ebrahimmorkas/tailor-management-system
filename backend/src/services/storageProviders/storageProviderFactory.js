import cloudinaryProvider from './cloudinaryProvider.js';
import imagekitProvider from './imagekitProvider.js';
import localProvider from './localProvider.js';
import { awsProvider, r2Provider } from './s3Provider.js';
import { STORAGE_PROVIDERS } from '../../constants/storageConstants.js';

// Every adapter has the same interface, for images, videos and files alike:
//   upload(source, target, credentials) -> Promise<{ url, key }>
//     source      { buffer } (images, files) or { filePath } (videos)
//     target      { area, folder, fileName, extension, path, contentType }
//     credentials the account to use, from storageCredentialsService -
//                 adapters never read .env themselves.
// A new provider = one new adapter + one line here (and its fields in
// PROVIDER_CREDENTIAL_FIELDS).
const providers = Object.freeze({
    [STORAGE_PROVIDERS.CLOUDINARY]: cloudinaryProvider,
    [STORAGE_PROVIDERS.AWS]: awsProvider,
    [STORAGE_PROVIDERS.R2]: r2Provider,
    [STORAGE_PROVIDERS.IMAGEKIT]: imagekitProvider,
    [STORAGE_PROVIDERS.LOCAL]: localProvider
});

const getStorageProvider = (providerName) => {
    try {
        const provider = providers[providerName];
        if (!provider) {
            throw new Error(`Unsupported storage provider: ${providerName}`);
        }
        return provider;
    } catch (err) {
        throw err;
    }
};

export default getStorageProvider;
