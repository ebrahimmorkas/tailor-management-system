import fs from 'node:fs/promises';
import path from 'node:path';

// This server's own disk. "credentials" is { basePath, publicPath } from
// config/storageProviderConfig.js. Files are served read-only by app.js.

// source: { buffer } or { filePath }  ->  { url, key }
const upload = async (source, target, credentials) => {
    try {
        const { basePath, publicPath } = credentials;
        const absolutePath = path.resolve(basePath, ...target.path.split('/'));

        // target.path is built only from safe parts (see buildStoragePath);
        // this is a last guard that nothing can be written outside basePath.
        if (!absolutePath.startsWith(path.resolve(basePath) + path.sep)) {
            throw new Error('Refused to write a file outside the local storage folder.');
        }

        await fs.mkdir(path.dirname(absolutePath), { recursive: true });
        if (source.filePath) {
            // COPYFILE_EXCL: never overwrite an existing file.
            await fs.copyFile(source.filePath, absolutePath, fs.constants.COPYFILE_EXCL);
        } else {
            await fs.writeFile(absolutePath, source.buffer, { flag: 'wx' });
        }

        return { url: `${publicPath}/${target.path}`, key: target.path };
    } catch (err) {
        throw err;
    }
};

export default { upload };
