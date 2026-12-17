import EmbroideryMaster from '../src/models/EmbroideryMaster.js';
import { runSeed } from '../seeds/seedUtils.js';

// One-time migration: an embroidery name is now unique per type (hand /
// machine), so the old unique index on the name alone has to go - until it
// does, "Zari" cannot be saved as both hand and machine.
//
//   npm run migrate:embroidery-type      (also run by npm run seed:dev)
//
// Run it once on every database, production included (indexes are not built
// automatically there). The new index is built first, so names stay protected
// throughout. No record is changed: embroidery saved before types existed
// has none until it is edited. Safe to re-run.
const OLD_INDEX = 'vendorId_1_nameKey_1';

runSeed('embroideryTypeIndex', async () => {
    try {
        await EmbroideryMaster.createIndexes();
        const indexes = await EmbroideryMaster.collection.indexes();
        if (!indexes.some((index) => index.name === OLD_INDEX)) return { message: 'old name index already gone' };
        await EmbroideryMaster.collection.dropIndex(OLD_INDEX);
        return { message: 'name is now unique per embroidery type (old name index dropped)' };
    } catch (err) {
        throw err;
    }
});
