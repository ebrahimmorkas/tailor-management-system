import crypto from 'node:crypto';
import mongoose from 'mongoose';

const sendSuccess = (res, statusCode, message, data = null) => {
  // Same guard as sendError - never answer a request twice.
  if (res.headersSent) return;
  const payload = { success: true, message };
  if (data !== null) payload.data = data;
  return res.status(statusCode).json(payload);
};

const sendError = (res, statusCode, message, errors = null) => {
  // logException() may already have answered this request with a 500 (error
  // reference) - a second response would throw ERR_HTTP_HEADERS_SENT.
  if (res.headersSent) return;
  const payload = { success: false, message };
  if (errors) payload.errors = errors;
  return res.status(statusCode).json(payload);
};

// What every service returns, so controllers can answer uniformly.
const returnResult = (isSuccess, statusCode, message, meta = {}) => {
  return { isSuccess, statusCode, message, meta };
};

// Two-level feature check (same signature as the e-commerce project):
//   1. WebsiteMaster (platform-wide) off -> off for EVERY vendor, whatever
//      their CompanyMaster says (temporaryFeatureOffMessage).
//   2. Otherwise this vendor's CompanyMaster decides
//      (featureDisabledForVendorMessage).
// Both masters use the same field name for a feature, so usually
// websiteMasterField === companyMasterField (the default).
// vendorId is unused today; kept so calls match the e-commerce project.
// eslint-disable-next-line no-unused-vars
const checkFeatureOnOrOff = async (vendorId, websiteMasterData, companyMasterData, websiteMasterField, companyMasterField = websiteMasterField) => {
  if (!websiteMasterData || !websiteMasterData[websiteMasterField]) {
    return returnResult(false, 403, websiteMasterData?.temporaryFeatureOffMessage
      || 'This feature is temporarily unavailable. Please check back later.');
  }

  if (!companyMasterData || !companyMasterData[companyMasterField]) {
    return returnResult(false, 403, websiteMasterData.featureDisabledForVendorMessage
      || 'This feature is not enabled for your account. Please contact support.');
  }

  return returnResult(true, 200, 'All Good');
};

// ---------------------------------------------------------------------------
// ID encoding: every MongoDB id sent to the browser is encoded, and decoded
// again when it comes back, so raw database ids never appear in the frontend
// or in URLs.
//
// ID_ENCRYPTION_KEY = 64 hex chars (32 bytes), ID_ENCRYPTION_IV = 32 hex
// chars (16 bytes), both in .env. Read on first use, not at import time.
// Without them a random key is used per process start, which means every
// encoded id becomes invalid on restart - so set them.
// ---------------------------------------------------------------------------
const ID_ENCRYPTION_ALGORITHM = 'aes-256-cbc';
let idEncryptionKey = null;
let idEncryptionIv = null;

const getIdCipherParams = () => {
  if (!idEncryptionKey) {
    idEncryptionKey = process.env.ID_ENCRYPTION_KEY
      ? Buffer.from(process.env.ID_ENCRYPTION_KEY, 'hex')
      : crypto.randomBytes(32);
    idEncryptionIv = process.env.ID_ENCRYPTION_IV
      ? Buffer.from(process.env.ID_ENCRYPTION_IV, 'hex')
      : crypto.randomBytes(16);
  }
  return { key: idEncryptionKey, iv: idEncryptionIv };
};

// Reversible encoding: raw Mongo ObjectId -> opaque string safe for a URL param.
const encodeId = (id) => {
  if (!id) return null;
  const { key, iv } = getIdCipherParams();
  const cipher = crypto.createCipheriv(ID_ENCRYPTION_ALGORITHM, key, iv);
  return cipher.update(id.toString(), 'utf8', 'base64url') + cipher.final('base64url');
};

// Reverse of encodeId: opaque string -> raw Mongo ObjectId string. Throws on
// a tampered value.
const decodeId = (encodedId) => {
  if (!encodedId) return null;
  const { key, iv } = getIdCipherParams();
  const decipher = crypto.createDecipheriv(ID_ENCRYPTION_ALGORITHM, key, iv);
  return decipher.update(encodedId, 'base64url', 'utf8') + decipher.final('utf8');
};

// decodeId for ids a client sends in a form: a tampered/garbage value
// returns null instead of throwing, so the caller can answer with a plain
// 400 rather than a server error.
const tryDecodeId = (encodedId) => {
  try {
    return encodedId ? decodeId(encodedId) : null;
  } catch {
    return null;
  }
};

// ---------------------------------------------------------------------------
// Secret encryption: for real secrets stored in the database (a vendor's own
// API keys, SMTP password, ...) - never for ids. Unlike encodeId, this uses a
// fresh random IV per call plus a GCM auth tag, so the same secret never
// encrypts the same way twice and tampering is detected.
//
// CREDENTIALS_ENCRYPTION_KEY = 64 hex chars (32 bytes) in .env. Unlike the
// e-commerce version there is NO random fallback: a random key would make
// every stored secret undecryptable after a restart, so a missing key fails
// loudly instead.
// ---------------------------------------------------------------------------
const SECRET_ENCRYPTION_ALGORITHM = 'aes-256-gcm';
let secretEncryptionKey = null;

const getSecretEncryptionKey = () => {
  if (!secretEncryptionKey) {
    const hex = process.env.CREDENTIALS_ENCRYPTION_KEY || '';
    if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
      throw new Error('CREDENTIALS_ENCRYPTION_KEY must be set to 64 hex characters (32 bytes).');
    }
    secretEncryptionKey = Buffer.from(hex, 'hex');
  }
  return secretEncryptionKey;
};

// Plain text -> "iv:authTag:cipherText" (hex), for storage.
const encryptSecret = (plainText) => {
  if (!plainText) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(SECRET_ENCRYPTION_ALGORITHM, getSecretEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString('hex'), authTag.toString('hex'), encrypted.toString('hex')].join(':');
};

// Reverse of encryptSecret. Throws if the value was tampered with or was
// encrypted with a different key.
const decryptSecret = (encryptedText) => {
  if (!encryptedText) return null;
  const [ivHex, authTagHex, dataHex] = encryptedText.split(':');
  const decipher = crypto.createDecipheriv(SECRET_ENCRYPTION_ALGORITHM, getSecretEncryptionKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
  return decrypted.toString('utf8');
};

// ---------------------------------------------------------------------------
// Vendor-scoped document helpers
//
// Generic read / update / activate / deactivate / delete / clone for any model that has a
// vendorId field. Every one of them:
//   - REQUIRES vendorId (a missing/invalid one is a programming error and
//     throws - it is never silently skipped), and puts it in every query, so
//     vendor A can never read, change, delete or clone vendor B's documents;
//   - refuses models without a vendorId field (platform-level collections
//     such as WebsiteMaster / ModuleMaster are not handled here);
//   - treats soft-deleted documents (status 'D') as not existing;
//   - expects RAW ids - decode ids coming from the browser first
//     (tryDecodeId) and answer 400 when that fails;
//   - returns returnResult(...) - { isSuccess, statusCode, message, meta }.
//
// Never pass client input (req.body / req.query) straight in as `filter` or
// `data` - validate it with Joi first (middlewares/validate.js).
// ---------------------------------------------------------------------------

// Fields a generic update/clone must never take from the caller's data: the
// identity, the tenant, and the audit trail (set only by these helpers).
const PROTECTED_FIELDS = [
  '_id', '__v', 'vendorId', 'createdAt', 'updatedAt',
  'createdBy', 'updatedBy', 'deletedBy', 'deletedDate',
  'activeMarkedBy', 'activeMarkedDate', 'inActiveMarkedBy', 'inactiveMarkedDate'
];

const STATUS_LABELS = { A: 'active', I: 'inactive' };
const MAX_PAGE_SIZE = 500;

const isValidObjectId = (id) => !!id && mongoose.Types.ObjectId.isValid(id) && String(new mongoose.Types.ObjectId(String(id))) === String(id);

// Same contract as the e-commerce validateObjectId: one id or an array of ids.
const validateObjectId = (ids) => {
  if (Array.isArray(ids)) {
    if (ids.length === 0) return { valid: false, message: 'At least one ID is required.' };
    const invalidIds = ids.filter((id) => !isValidObjectId(id));
    if (invalidIds.length > 0) return { valid: false, message: 'One or more IDs are invalid.', invalidIds };
    return { valid: true };
  }
  if (!ids) return { valid: false, message: 'ID is required.' };
  if (!isValidObjectId(ids)) return { valid: false, message: 'Invalid ID format.' };
  return { valid: true };
};

// Programming-error guards: these throw (-> logException -> 500), because a
// call without a proper vendor scope must never quietly run.
const assertVendorScope = (Model, vendorId) => {
  if (!Model || typeof Model.find !== 'function' || !Model.schema) {
    throw new Error('Document helper called without a valid Mongoose model.');
  }
  if (!Model.schema.path('vendorId')) {
    throw new Error(`Model "${Model.modelName}" has no vendorId field - vendor-scoped helpers cannot be used on it.`);
  }
  if (!isValidObjectId(vendorId)) {
    throw new Error(`Document helper on "${Model.modelName}" called without a valid vendorId.`);
  }
};

const uniqueIds = (ids) => [...new Set(ids.map(String))];

// Removes PROTECTED_FIELDS (and, unless allowed, status) from caller data.
const stripProtectedFields = (data, { keepStatus = false } = {}) => {
  const clean = { ...(data || {}) };
  PROTECTED_FIELDS.forEach((field) => delete clean[field]);
  if (!keepStatus) delete clean.status;
  return clean;
};

// The $set for a status change, with its audit fields.
const buildStatusChange = (status, userId, now = new Date()) => (
  status === 'A'
    ? { status: 'A', activeMarkedBy: userId || null, activeMarkedDate: now }
    : { status: 'I', inActiveMarkedBy: userId || null, inactiveMarkedDate: now }
);

// The status a clone may start with: 'A' or 'I' (a copy can never start deleted).
const validateCloneStatus = (status) => {
  if (status === undefined || status === 'A' || status === 'I') return null;
  return returnResult(false, 400, 'A copy can only start as A (active) or I (inactive).');
};

const notFound = (Model) => returnResult(false, 404, `${Model.modelName} not found.`);

// Ids (raw) in `ids` that exist for this vendor and are not deleted.
const findLiveIds = async (Model, vendorId, ids) => {
  const docs = await Model.find({ _id: { $in: ids }, vendorId, status: { $ne: 'D' } }, { _id: 1 }).lean();
  const found = new Set(docs.map((d) => String(d._id)));
  return { foundIds: ids.filter((id) => found.has(id)), missingIds: ids.filter((id) => !found.has(id)) };
};

// Validates and de-duplicates a list of ids, and finds which of them this
// vendor actually has. requireAll (default): any missing id -> 404, nothing changes.
const resolveTargetIds = async (Model, vendorId, ids, requireAll) => {
  const idCheck = validateObjectId(ids);
  if (!idCheck.valid) return { error: returnResult(false, 400, idCheck.message, { invalidIds: idCheck.invalidIds }) };
  const targetIds = uniqueIds(ids);
  const { foundIds, missingIds } = await findLiveIds(Model, vendorId, targetIds);
  if (foundIds.length === 0 || (requireAll && missingIds.length > 0)) {
    return { error: returnResult(false, 404, `One or more ${Model.modelName} records were not found.`, { missingIds }) };
  }
  return { foundIds, missingIds };
};

/**
 * One document of this vendor.
 * @param {Object} [options]
 * @param {'A'|'I'} [options.status] - only match this status (default: active or inactive)
 * @param {string|Object} [options.select] - projection
 * @param {string|Object|Array} [options.populate]
 * @param {boolean} [options.lean=true]
 * @returns returnResult - meta.document
 */
const getDocument = async (Model, vendorId, id, options = {}) => {
  assertVendorScope(Model, vendorId);
  const idCheck = validateObjectId(id);
  if (!idCheck.valid) return returnResult(false, 400, idCheck.message);

  const { status, select, populate, lean = true } = options;
  let query = Model.findOne({ _id: id, vendorId, status: status || { $ne: 'D' } });
  if (select) query = query.select(select);
  if (populate) query = query.populate(populate);
  if (lean) query = query.lean();

  const document = await query;
  if (!document) return notFound(Model);
  return returnResult(true, 200, `${Model.modelName} fetched successfully`, { document });
};

/**
 * Many documents of this vendor.
 * @param {Object} [filter] - extra conditions (vendorId and the status rule are always added on top)
 * @param {Object} [options]
 * @param {'A'|'I'|Array<'A'|'I'>} [options.status] - default: active and inactive
 * @param {Object|string} [options.sort] - default { createdAt: -1 }
 * @param {number} [options.page] / [options.limit] - pagination; limit is capped at 500.
 *   Without limit every match is returned.
 * @param {string|Object} [options.select]
 * @param {string|Object|Array} [options.populate]
 * @param {boolean} [options.lean=true]
 * @returns returnResult - meta { documents, total, page, limit }
 */
const getDocuments = async (Model, vendorId, filter = {}, options = {}) => {
  assertVendorScope(Model, vendorId);
  const { status, sort = { createdAt: -1 }, select, populate, lean = true } = options;

  const statuses = [].concat(status || []).filter((s) => s === 'A' || s === 'I');
  // vendorId and status are set AFTER the caller's filter, so a filter can
  // never widen the query to another vendor or to deleted documents.
  const query = {
    ...filter,
    vendorId,
    status: statuses.length ? { $in: statuses } : { $ne: 'D' }
  };

  const limit = options.limit ? Math.min(Math.max(parseInt(options.limit, 10) || 1, 1), MAX_PAGE_SIZE) : null;
  const page = limit ? Math.max(parseInt(options.page, 10) || 1, 1) : 1;

  let findQuery = Model.find(query).sort(sort);
  if (limit) findQuery = findQuery.skip((page - 1) * limit).limit(limit);
  if (select) findQuery = findQuery.select(select);
  if (populate) findQuery = findQuery.populate(populate);
  if (lean) findQuery = findQuery.lean();

  const [documents, total] = await Promise.all([
    findQuery,
    limit ? Model.countDocuments(query) : null
  ]);

  return returnResult(true, 200, `${Model.modelName} records fetched successfully`, {
    documents,
    total: total ?? documents.length,
    page,
    limit
  });
};

// Update changes DATA only. Status has its own functions - activate /
// deactivate / delete below - so a form can never change it by accident, and
// each status change keeps its own audit fields, rules and permissions.
const STATUS_IN_UPDATE_MESSAGE = 'Status cannot be changed through update - use activate, deactivate or delete.';

/**
 * Updates the data of one document of this vendor (active or inactive, never
 * a deleted one). vendorId, _id and the audit fields are ignored if present
 * in `data`; `status` is refused (400). Schema validators run on the update.
 * @returns returnResult - meta.document (the updated document)
 */
const updateDocument = async (Model, vendorId, id, data, userId) => {
  assertVendorScope(Model, vendorId);
  const idCheck = validateObjectId(id);
  if (!idCheck.valid) return returnResult(false, 400, idCheck.message);
  if (data && data.status !== undefined) return returnResult(false, 400, STATUS_IN_UPDATE_MESSAGE);

  const changes = stripProtectedFields(data);
  if (Object.keys(changes).length === 0) return returnResult(false, 400, 'Nothing to update.');

  const document = await Model.findOneAndUpdate(
    { _id: id, vendorId, status: { $ne: 'D' } },
    { $set: { ...changes, updatedBy: userId || null } },
    { returnDocument: 'after', runValidators: true, lean: true }
  );
  if (!document) return notFound(Model);
  return returnResult(true, 200, `${Model.modelName} updated successfully`, { document });
};

/**
 * Applies the same data to many documents of this vendor. Same rules as
 * updateDocument.
 * @param {Object} [options]
 * @param {boolean} [options.requireAll=true] - if any id is missing (or another vendor's),
 *   nothing is changed and 404 is returned. false = update the ones found and report the rest.
 * @returns returnResult - meta { updatedIds, missingIds, modifiedCount }
 */
const updateDocuments = async (Model, vendorId, ids, data, userId, options = {}) => {
  assertVendorScope(Model, vendorId);
  const { requireAll = true } = options;
  if (data && data.status !== undefined) return returnResult(false, 400, STATUS_IN_UPDATE_MESSAGE);

  const changes = stripProtectedFields(data);
  if (Object.keys(changes).length === 0) return returnResult(false, 400, 'Nothing to update.');

  const target = await resolveTargetIds(Model, vendorId, ids, requireAll);
  if (target.error) return target.error;
  const { foundIds, missingIds } = target;

  const result = await Model.updateMany(
    { _id: { $in: foundIds }, vendorId, status: { $ne: 'D' } },
    { $set: { ...changes, updatedBy: userId || null } },
    { runValidators: true }
  );
  return returnResult(true, 200, `${foundIds.length} ${Model.modelName} record(s) updated`, {
    updatedIds: foundIds,
    missingIds,
    modifiedCount: result.modifiedCount
  });
};

// Shared by activate/deactivate (single). Atomic: only a live document whose
// status actually changes is written (and audited). Already in that status ->
// success with changed: false, nothing written.
const changeDocumentStatus = async (Model, vendorId, id, status, userId) => {
  assertVendorScope(Model, vendorId);
  const idCheck = validateObjectId(id);
  if (!idCheck.valid) return returnResult(false, 400, idCheck.message);

  const label = STATUS_LABELS[status];
  const document = await Model.findOneAndUpdate(
    { _id: id, vendorId, status: { $nin: ['D', status] } },
    { $set: { ...buildStatusChange(status, userId), updatedBy: userId || null } },
    { returnDocument: 'after', lean: true }
  );
  if (document) return returnResult(true, 200, `${Model.modelName} marked ${label}`, { document, changed: true });

  const unchanged = await Model.findOne({ _id: id, vendorId, status }).lean();
  if (unchanged) return returnResult(true, 200, `${Model.modelName} is already ${label}`, { document: unchanged, changed: false });
  return notFound(Model);
};

// Shared by activate/deactivate (many). Documents already in that status are
// counted as done but not rewritten (their audit fields stay as they were).
const changeDocumentsStatus = async (Model, vendorId, ids, status, userId, options = {}) => {
  assertVendorScope(Model, vendorId);
  const { requireAll = true } = options;

  const target = await resolveTargetIds(Model, vendorId, ids, requireAll);
  if (target.error) return target.error;
  const { foundIds, missingIds } = target;

  const result = await Model.updateMany(
    { _id: { $in: foundIds }, vendorId, status: { $nin: ['D', status] } },
    { $set: { ...buildStatusChange(status, userId), updatedBy: userId || null } }
  );
  return returnResult(true, 200, `${foundIds.length} ${Model.modelName} record(s) marked ${STATUS_LABELS[status]}`, {
    updatedIds: foundIds,
    missingIds,
    modifiedCount: result.modifiedCount
  });
};

/**
 * Marks one document of this vendor active (status 'A', activeMarkedBy, activeMarkedDate).
 * A deleted document cannot be activated.
 * @returns returnResult - meta { document, changed }
 */
const activateDocument = (Model, vendorId, id, userId) => changeDocumentStatus(Model, vendorId, id, 'A', userId);

/**
 * Marks one document of this vendor inactive (status 'I', inActiveMarkedBy, inactiveMarkedDate).
 * @returns returnResult - meta { document, changed }
 */
const deactivateDocument = (Model, vendorId, id, userId) => changeDocumentStatus(Model, vendorId, id, 'I', userId);

/**
 * Marks many documents of this vendor active.
 * @param {Object} [options] - { requireAll = true }, see updateDocuments
 * @returns returnResult - meta { updatedIds, missingIds, modifiedCount }
 */
const activateDocuments = (Model, vendorId, ids, userId, options) => changeDocumentsStatus(Model, vendorId, ids, 'A', userId, options);

/**
 * Marks many documents of this vendor inactive.
 * @param {Object} [options] - { requireAll = true }, see updateDocuments
 * @returns returnResult - meta { updatedIds, missingIds, modifiedCount }
 */
const deactivateDocuments = (Model, vendorId, ids, userId, options) => changeDocumentsStatus(Model, vendorId, ids, 'I', userId, options);

/**
 * Soft-deletes one document of this vendor: status 'D', deletedBy, deletedDate.
 * The document stays in the database but every helper treats it as gone.
 * @returns returnResult
 */
const deleteDocument = async (Model, vendorId, id, userId) => {
  assertVendorScope(Model, vendorId);
  const idCheck = validateObjectId(id);
  if (!idCheck.valid) return returnResult(false, 400, idCheck.message);

  const document = await Model.findOneAndUpdate(
    { _id: id, vendorId, status: { $ne: 'D' } },
    { $set: { status: 'D', deletedBy: userId || null, deletedDate: new Date() } },
    { returnDocument: 'after', lean: true }
  );
  if (!document) return notFound(Model);
  return returnResult(true, 200, `${Model.modelName} deleted successfully`, { deletedId: String(document._id) });
};

/**
 * Soft-deletes many documents of this vendor.
 * @param {Object} [options]
 * @param {boolean} [options.requireAll=true] - see updateDocuments
 * @returns returnResult - meta { deletedIds, missingIds }
 */
const deleteDocuments = async (Model, vendorId, ids, userId, options = {}) => {
  assertVendorScope(Model, vendorId);
  const { requireAll = true } = options;

  const target = await resolveTargetIds(Model, vendorId, ids, requireAll);
  if (target.error) return target.error;
  const { foundIds, missingIds } = target;

  await Model.updateMany(
    { _id: { $in: foundIds }, vendorId, status: { $ne: 'D' } },
    { $set: { status: 'D', deletedBy: userId || null, deletedDate: new Date() } }
  );
  return returnResult(true, 200, `${foundIds.length} ${Model.modelName} record(s) deleted`, { deletedIds: foundIds, missingIds });
};

/**
 * Creates a copy of one document of this vendor, inside the same vendor.
 * The copy gets a new _id, fresh audit fields (createdBy = userId) and status
 * 'A' unless overridden. Fields with unique indexes (codes, names, ...) must
 * be given new values through `overrides`, or the insert fails with 409.
 * @param {Object} [options]
 * @param {Object} [options.overrides] - values for the copy, e.g. { name: 'Shirt (Copy)', code: 'SH-002' }
 * @param {string[]} [options.omitFields] - fields to leave out of the copy (e.g. counters, history)
 * @returns returnResult - meta.document (the new copy)
 */
const cloneDocument = async (Model, vendorId, id, userId, options = {}) => {
  assertVendorScope(Model, vendorId);
  const idCheck = validateObjectId(id);
  if (!idCheck.valid) return returnResult(false, 400, idCheck.message);

  const { overrides = {}, omitFields = [] } = options;
  const statusError = validateCloneStatus(overrides.status);
  if (statusError) return statusError;

  const source = await Model.findOne({ _id: id, vendorId, status: { $ne: 'D' } }).lean();
  if (!source) return notFound(Model);

  const copy = stripProtectedFields(source);
  omitFields.forEach((field) => delete copy[field]);
  Object.assign(copy, stripProtectedFields(overrides, { keepStatus: true }));

  try {
    const created = await Model.create({
      ...copy,
      vendorId,
      status: copy.status || 'A',
      createdBy: userId || null
    });
    return returnResult(true, 201, `${Model.modelName} cloned successfully`, { document: created.toObject() });
  } catch (err) {
    if (err.code === 11000) {
      return returnResult(false, 409, `A ${Model.modelName} with the same unique value already exists - change it in the copy.`, {
        duplicateFields: Object.keys(err.keyValue || {})
      });
    }
    throw err;
  }
};

/**
 * Whether every id exists for this vendor (not deleted). Useful before
 * linking documents together (e.g. an order's customerId).
 * @returns returnResult - meta.missingIds when some are missing
 */
const checkDocumentsExist = async (Model, vendorId, ids) => {
  assertVendorScope(Model, vendorId);
  const idCheck = validateObjectId(ids);
  if (!idCheck.valid) return returnResult(false, 400, idCheck.message, { invalidIds: idCheck.invalidIds });
  const { missingIds } = await findLiveIds(Model, vendorId, uniqueIds([].concat(ids)));
  if (missingIds.length > 0) {
    return returnResult(false, 404, `One or more ${Model.modelName} records were not found.`, { missingIds });
  }
  return returnResult(true, 200, 'All records exist');
};

// Runs `operationFn` once per id, best-effort (copied from the e-commerce
// project) - one id's failure is recorded and the loop continues. For bulk
// actions that need per-record business rules the helpers above can't
// express. operationFn(id) must resolve to a returnResult(...) object.
const runBulkOperation = async (ids, operationFn) => {
  const results = [];
  let successCount = 0;
  let failureCount = 0;

  for (const id of ids) {
    const result = await operationFn(id);
    const isSuccess = !!(result && result.isSuccess);
    if (isSuccess) successCount++;
    else failureCount++;
    results.push({ id, isSuccess, message: result ? result.message : 'Unknown error' });
  }

  return { results, successCount, failureCount };
};

export default {
  sendSuccess,
  sendError,
  returnResult,
  checkFeatureOnOrOff,
  encodeId,
  decodeId,
  tryDecodeId,
  encryptSecret,
  decryptSecret,
  validateObjectId,
  getDocument,
  getDocuments,
  updateDocument,
  updateDocuments,
  activateDocument,
  activateDocuments,
  deactivateDocument,
  deactivateDocuments,
  deleteDocument,
  deleteDocuments,
  cloneDocument,
  checkDocumentsExist,
  runBulkOperation
};
