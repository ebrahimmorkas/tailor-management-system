import MeasurementMaster from '../src/models/MeasurementMaster.js';
import precedenceService from '../src/services/common/precedenceService.js';
import common from '../src/utils/common.js';
import { runSeed } from '../seeds/seedUtils.js';

// One-time migration: gives every live record saved before `precedence`
// existed a position, in the order the records were created (oldest = 1).
//
//   npm run migrate:precedence      (also run by npm run seed:dev)
//
// Only vendors that still have an un-numbered live record are touched, so it
// is safe to re-run; it holds the same list lock the services use. Add a
// model here when precedence is added to another existing module.
const TARGETS = [
    { Model: MeasurementMaster, label: 'measurements' }
];

const backfillModel = async ({ Model, label }) => {
    try {
        const vendorIds = await Model.distinct('vendorId', {
            status: { $in: precedenceService.LIVE_STATUSES },
            precedence: null // missing or null
        });

        let renumbered = 0;
        for (const vendorId of vendorIds) {
            const scope = { vendorId };
            const result = await precedenceService.withScopeLocks(vendorId, [{ Model, scope }], async () => {
                try {
                    const count = await precedenceService.resequence(Model, scope, { createdAt: 1, _id: 1 });
                    return common.returnResult(true, 200, 'Renumbered', { count });
                } catch (err) {
                    throw err;
                }
            });
            if (!result.isSuccess) throw new Error(`${label}, vendor ${vendorId}: ${result.message}`);
            renumbered += result.meta.count;
        }
        return `${label}: ${vendorIds.length} vendor(s), ${renumbered} record(s) numbered`;
    } catch (err) {
        throw err;
    }
};

runSeed('backfillPrecedence', async () => {
    try {
        const lines = [];
        for (const target of TARGETS) lines.push(await backfillModel(target));
        return { message: lines.join('; ') };
    } catch (err) {
        throw err;
    }
});
