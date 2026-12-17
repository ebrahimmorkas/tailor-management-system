import { apiRequest, apiUpload } from '../../../../utils/apiClient';

const BASE = '/embroidery-master';
const id = (value) => encodeURIComponent(value);

const toQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, value);
  });
  return query.toString();
};

// The form as multipart/form-data: the text fields, the NEW image files (in
// "images") and imageOrder - the final image list in order, each entry an
// existing image's _id or "new:<n>" (the n-th new file). Only send precedence
// when one was typed (missing = server decides: create -> last, update ->
// keep its place).
const toFormData = ({ name, embroideryType, code, price, description, precedence, images = [] }) => {
  const form = new FormData();
  form.append('name', name);
  form.append('embroideryType', embroideryType);
  form.append('code', code);
  form.append('price', price === null || price === undefined ? '' : String(price));
  form.append('description', description || '');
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
 * @param {Object} params - { page, limit, search, status ('all'|'A'|'I'), embroideryType ('all'|'HAND'|'MACHINE'), sortBy, fromDate, toDate (ISO) }
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ embroideries, pagination, usage: { used, limit, remaining }, canWrite,
 *   imageRules: { maxImages, maxSizeMB, allowedFormats } }>}
 */
export const getEmbroideries = (params, signal) => apiRequest(`${BASE}/get-embroideries?${toQuery(params)}`, { signal });

/**
 * @param {Object} values - { name, embroideryType ('HAND'|'MACHINE'), code, price, description, precedence, images: [{ id } | { file }] }
 * @param {(fraction: number) => void} [onProgress] - upload progress, 0..1
 */
export const createEmbroidery = (values, onProgress) =>
  apiUpload(`${BASE}/create-embroidery`, { method: 'POST', body: toFormData(values), onProgress });

export const updateEmbroidery = (embroideryId, values, onProgress) =>
  apiUpload(`${BASE}/update-embroidery/${id(embroideryId)}`, { method: 'PUT', body: toFormData(values), onProgress });

/** One step in the vendor's order. @param {'up'|'down'} direction */
export const moveEmbroidery = (embroideryId, direction) =>
  apiRequest(`${BASE}/move-embroidery/${id(embroideryId)}`, { method: 'PATCH', body: { direction } });

export const activateEmbroidery = (embroideryId) =>
  apiRequest(`${BASE}/activate-embroidery/${id(embroideryId)}`, { method: 'PATCH' });

export const deactivateEmbroidery = (embroideryId) =>
  apiRequest(`${BASE}/deactivate-embroidery/${id(embroideryId)}`, { method: 'PATCH' });

export const deleteEmbroidery = (embroideryId) =>
  apiRequest(`${BASE}/delete-embroidery/${id(embroideryId)}`, { method: 'DELETE' });
