import { apiRequest } from '../../../../utils/apiClient';

const BASE = '/work-assignments';
const MY_WORK = '/my-work';
const id = (value) => encodeURIComponent(value);

const toQuery = (params) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '' && value !== false) query.set(key, value);
  });
  return query.toString();
};

// A set picked with its pieces, as the backend takes it.
const toLines = (lines) => lines.map(({ clothTypeId, subTypeId, setKey, pieces }) => ({
  clothTypeId, subTypeId: subTypeId || null, setKey, pieces: Number(pieces),
}));

// --- One order's work --------------------------------------------------------

/**
 * The order's work screen.
 * @returns {Promise<{ order, items: [{ clothTypeId, clothTypeName, flow, sets }], assignments,
 *   deliveries, flows, works, today, limits }>}
 */
export const getOrderWork = (orderId, signal) => apiRequest(`${BASE}/get-order-work/${id(orderId)}`, { signal });

/** Active staff who do this work, least busy first. */
export const getWorkers = (workId, signal) => apiRequest(`${BASE}/get-workers/${id(workId)}`, { signal });

/** flowId null = no flow. */
export const setItemFlow = (orderId, clothTypeId, flowId) =>
  apiRequest(`${BASE}/set-item-flow/${id(orderId)}`, { method: 'PATCH', body: { clothTypeId, flowId: flowId || null } });

/**
 * Give one work's pieces to one or more workers at once.
 * @param {Object} values - { workId, fromWorkId (moving on from this work; optional), shares: [{ workerId,
 *   lines: [{ clothTypeId, subTypeId, setKey, pieces }], priority, startDate, endDate, givenDate }] }
 */
export const assignWork = (orderId, values) => apiRequest(`${BASE}/assign-work/${id(orderId)}`, {
  method: 'POST',
  body: {
    workId: values.workId,
    fromWorkId: values.fromWorkId || null,
    shares: values.shares.map((share) => ({
      workerId: share.workerId,
      lines: toLines(share.lines),
      priority: share.priority,
      startDate: share.startDate || null,
      endDate: share.endDate || null,
      givenDate: share.givenDate || null,
    })),
  },
});

/** @param {Object} values - { date, note, lines, confirmNotReady } */
export const deliverOrder = (orderId, values) => apiRequest(`${BASE}/deliver-order/${id(orderId)}`, {
  method: 'POST',
  body: { date: values.date || null, note: values.note || '', lines: toLines(values.lines), confirmNotReady: !!values.confirmNotReady },
});

export const undoLastDelivery = (orderId) => apiRequest(`${BASE}/undo-delivery/${id(orderId)}`, { method: 'PATCH' });

// --- Assignments ---------------------------------------------------------------

/**
 * @param {Object} params - { page, limit, search, workStatus ('open'|'all'|status), workId, workerId,
 *   orderId, workLocation, priority, overdue, sortBy }
 */
export const getAssignments = (params, signal) => apiRequest(`${BASE}/get-assignments?${toQuery(params)}`, { signal });

export const getFilterOptions = (signal) => apiRequest(`${BASE}/get-filter-options`, { signal });

/** One assignment with its history (newest first). */
export const getAssignment = (assignmentId, signal) => apiRequest(`${BASE}/get-assignment/${id(assignmentId)}`, { signal });

/** @param {Object} values - { pieces, priority, startDate, endDate } */
export const updateAssignment = (assignmentId, values) => apiRequest(`${BASE}/update-assignment/${id(assignmentId)}`, {
  method: 'PUT',
  body: {
    pieces: Number(values.pieces),
    priority: values.priority,
    startDate: values.startDate || null,
    endDate: values.endDate || null,
  },
});

export const giveAssignment = (assignmentId, date) =>
  apiRequest(`${BASE}/give-assignment/${id(assignmentId)}`, { method: 'PATCH', body: { date: date || null } });

/** @param {Object} values - { pieces, date, note } */
export const receiveAssignment = (assignmentId, values) => apiRequest(`${BASE}/receive-assignment/${id(assignmentId)}`, {
  method: 'PATCH',
  body: { pieces: Number(values.pieces), date: values.date || null, note: values.note || '' },
});

export const undoReceipt = (assignmentId) => apiRequest(`${BASE}/undo-receipt/${id(assignmentId)}`, { method: 'PATCH' });

export const cancelAssignment = (assignmentId, reason) =>
  apiRequest(`${BASE}/cancel-assignment/${id(assignmentId)}`, { method: 'PATCH', body: { reason: reason || '' } });

export const reassignAssignment = (assignmentId, workerId, note) =>
  apiRequest(`${BASE}/reassign-assignment/${id(assignmentId)}`, { method: 'PATCH', body: { workerId, note: note || '' } });

// --- Dashboard / My Work -----------------------------------------------------------

/**
 * The shop dashboard.
 * @returns {Promise<{ today, limits, cards: { readyOrders },
 *   steps: [{ work: { _id, name, workLocation }, done, tentative, rows: [{ orderId, orderNumber, customerName,
 *   customerPhone, deliveryDate, clothTypeId, clothTypeName, subTypeId, subTypeName, setKey, setNumber, quantity,
 *   done, tentative, nextWork: { _id, name }, dueBack: [assignment] }] }] }>}
 */
export const getDashboard = (signal) => apiRequest(`${BASE}/get-dashboard`, { signal });

/**
 * The signed-in user's own dashboard (in-house and out-house work).
 * @returns {Promise<{ today, cards: { works, piecesLeft, late, dueToday, doneToday, doneWeek, doneMonth },
 *   work, totalWork, recentDone, workNames, limits }>}
 */
export const getMyDashboard = (signal) => apiRequest(`${MY_WORK}/get-my-dashboard`, { signal });

/**
 * One of the user's own works with what to make.
 * @returns {Promise<{ assignment, orderDate, deliveryDate, steps,
 *   set: { quantity, description, measurements, embroideries, makkhis, fabrics }|null }>}
 */
export const getMyWorkDetails = (assignmentId, signal) => apiRequest(`${MY_WORK}/get-my-work-details/${id(assignmentId)}`, { signal });

/** @param {Object} params - { view: 'open'|'done', page, limit } */
export const getMyWork = (params, signal) => apiRequest(`${MY_WORK}/get-my-work?${toQuery(params)}`, { signal });

export const startMyWork = (assignmentId) => apiRequest(`${MY_WORK}/start/${id(assignmentId)}`, { method: 'PATCH' });

/** pieces null = every piece left. */
export const completeMyWork = (assignmentId, pieces, note) => apiRequest(`${MY_WORK}/complete/${id(assignmentId)}`, {
  method: 'PATCH',
  body: { pieces: pieces ? Number(pieces) : null, note: note || '' },
});
