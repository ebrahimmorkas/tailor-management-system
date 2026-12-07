import { apiRequest, apiUpload } from '../../../../utils/apiClient';

const BASE = '/fabric-master';
const id = (value) => encodeURIComponent(value);

const toQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return query.toString();
};

// The form as multipart/form-data: the text fields, stock as JSON
// ([{ rollSize, rolls }]), the NEW image files (in "images") and imageOrder -
// the final image list in order, each entry an existing image's _id or
// "new:<n>" (the n-th new file). Only send precedence when one was typed
// (missing = server decides: create -> last, update -> keep its place).
const toFormData = ({ name, code, pricePerMeter, description, stock = [], precedence, images = [] }) => {
  const form = new FormData();
  form.append('name', name);
  form.append('code', code);
  form.append('pricePerMeter', pricePerMeter === null || pricePerMeter === undefined ? '' : String(pricePerMeter));
  form.append('description', description || '');
  form.append('stock', JSON.stringify(stock));
  if (precedence !== '' && precedence !== undefined && precedence !== null) form.append('precedence', String(Number(precedence)));
  let newIndex = 0;
  const imageOrder = images.map((item) => {
    if (!item.file) return item.id;
    form.append('images', item.file);
    const token = `new:${newIndex}`;
    newIndex += 1;
    return token;
  });
  form.append('imageOrder', JSON.stringify(imageOrder));
  return form;
};

/**
 * @param {Object} params - { page, limit, search, status ('all'|'A'|'I'), sortBy, fromDate, toDate (ISO) }
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ fabrics, pagination, usage: { used, limit, remaining }, canWrite,
 *   rollSizes: number[], imageRules: { maxImages, maxSizeMB, allowedFormats } }>}
 *   Each fabric's stock: [{ rollSize, rolls, meters, isOffered }].
 */
export const getFabrics = (params, signal) => apiRequest(`${BASE}/get-fabrics?${toQuery(params)}`, { signal });

/**
 * @param {Object} values - { name, code, pricePerMeter, description, stock: [{ rollSize, rolls }],
 *   precedence, images: [{ id } | { file }] }
 * @param {(fraction: number) => void} [onProgress] - upload progress, 0..1
 */
export const createFabric = (values, onProgress) =>
  apiUpload(`${BASE}/create-fabric`, { method: 'POST', body: toFormData(values), onProgress });

export const updateFabric = (fabricId, values, onProgress) =>
  apiUpload(`${BASE}/update-fabric/${id(fabricId)}`, { method: 'PUT', body: toFormData(values), onProgress });

/** One step in the vendor's order. @param {'up'|'down'} direction */
export const moveFabric = (fabricId, direction) =>
  apiRequest(`${BASE}/move-fabric/${id(fabricId)}`, { method: 'PATCH', body: { direction } });

export const activateFabric = (fabricId) =>
  apiRequest(`${BASE}/activate-fabric/${id(fabricId)}`, { method: 'PATCH' });

export const deactivateFabric = (fabricId) =>
  apiRequest(`${BASE}/deactivate-fabric/${id(fabricId)}`, { method: 'PATCH' });

export const deleteFabric = (fabricId) =>
  apiRequest(`${BASE}/delete-fabric/${id(fabricId)}`, { method: 'DELETE' });
