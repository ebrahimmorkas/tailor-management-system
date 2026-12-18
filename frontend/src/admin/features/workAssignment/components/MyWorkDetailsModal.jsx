import { useEffect, useState } from 'react';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Modal from '../../../../components/common/Modal/Modal';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import ImageGalleryModal from '../../../../components/common/ImageGalleryModal';
import { nameWithType } from '../../embroideryMaster/constants/embroideryType';
import * as api from '../api/workAssignmentApi';
import { setLabel, formatDay, piecesText, isOutHouse } from '../constants/workAssignment';
import OrderCustomerLabel, { orderCustomerText } from '../../../../components/common/OrderCustomerLabel';

const Section = ({ title, children }) => (
  <section>
    <h3 className="mb-2 text-sm font-semibold text-gray-900">{title}</h3>
    {children}
  </section>
);

const withCode = (name, code) => (code ? `${name} (${code})` : name);

const DesignList = ({ designs, onPreview }) => (
  <ul className="space-y-2">
    {designs.map((design, index) => (
      <li key={`${design.code || design.name}-${index}`} className="flex items-center gap-3 rounded-lg border border-gray-200 p-2">
        {design.images.length > 0 && (
          <button
            type="button"
            onClick={() => onPreview(design)}
            aria-label={`See the pictures of ${design.name}`}
            className="h-16 w-16 shrink-0 overflow-hidden rounded-md border border-gray-200 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <img src={design.images[0].url} alt="" loading="lazy" className="h-full w-full object-cover" />
          </button>
        )}
        <span className="min-w-0">
          <span className="block break-words text-sm font-medium text-gray-900">{withCode(nameWithType(design.name, design.embroideryType), design.code)}</span>
          <span className="block text-xs text-gray-500">On {piecesText(design.pieces)}</span>
        </span>
      </li>
    ))}
  </ul>
);

// One fabric of the measurement. With a single fabric the pieces are the
// worker's own; with several, each fabric's share of the measurement.
const fabricText = (fabric, pieces) => [
  fabric.source === 'customer' ? "Customer's own fabric" : withCode(fabric.name || 'Fabric', fabric.code),
  piecesText(pieces),
  fabric.metersPerPiece ? `${fabric.metersPerPiece} m each` : '',
].filter(Boolean).join(' · ');

/**
 * Everything the worker needs for one of their own works: measurements,
 * designs, fabric, notes and the steps of the cloth. No prices. Open In House
 * work can be started / marked done from here.
 *
 * @param {string} props.assignmentId
 * @param {Function} props.onClose
 * @param {(assignment) => void} [props.onComplete] - Mark done (opens the pieces form)
 * @param {(assignment) => void} [props.onStart] - start work not handed over yet
 * @param {boolean} [props.busy] - a start is being saved
 */
const MyWorkDetailsModal = ({ assignmentId, onClose, onComplete, onStart, busy = false }) => {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [reloadKey, setReloadKey] = useState(0);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading', data: null, error: '' });
    api.getMyWorkDetails(assignmentId, controller.signal)
      .then((data) => setState({ status: 'ready', data, error: '' }))
      .catch((err) => {
        if (err?.name !== 'AbortError') setState({ status: 'error', data: null, error: err.message || 'Could not load the details.' });
      });
    return () => controller.abort();
  }, [assignmentId, reloadKey]);

  const { data } = state;
  const a = data?.assignment;
  const set = data?.set;
  const facts = a ? [
    ['Your pieces', `${a.completedPieces} of ${a.pieces} done`],
    ['Finish by', formatDay(a.endDate)],
    ['Given on', formatDay(a.givenDate)],
    ['Customer delivery', formatDay(data.deliveryDate)],
  ] : [];

  const left = a ? a.pieces - a.completedPieces : 0;
  const canAct = !!a && !isOutHouse(a) && (a.workStatus === 'ASSIGNED' || a.workStatus === 'IN_PROGRESS') && left > 0;
  const footer = canAct && (onComplete || onStart) ? (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button variant="outline" onClick={onClose}>Close</Button>
      {a.workStatus === 'ASSIGNED' && onStart && (
        <Button variant="secondary" onClick={() => onStart(a)} loading={busy} loadingText="Starting…">Start</Button>
      )}
      {onComplete && <Button variant="success" onClick={() => onComplete(a)} disabled={busy}>Mark done ({left} left)</Button>}
    </div>
  ) : null;

  return (
    <>
      <Modal
        isOpen
        onClose={onClose}
        title={a ? `${a.workName} · ${orderCustomerText({ name: a.customerName, orderNumber: a.orderNumber })}` : 'Work details'}
        size="xl"
        footer={footer}
      >
        {state.status === 'loading' && <div className="flex justify-center py-12"><Spinner size="lg" /></div>}
        {state.status === 'error' && (
          <EmptyState
            size="sm"
            title="Could not load the details"
            description={state.error}
            action={<Button variant="outline" onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>}
          />
        )}
        {a && (
          <div className="space-y-5">
            <div>
              <OrderCustomerLabel layout="stacked" size="md" as="p" name={a.customerName} phone={a.customerPhone} orderNumber={a.orderNumber} />
              <p className="text-sm font-medium text-gray-700">{setLabel(a)}</p>
            </div>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {facts.map(([label, value]) => (
                <div key={label} className="rounded-lg bg-gray-50 px-3 py-2">
                  <dt className="text-xs text-gray-500">{label}</dt>
                  <dd className="text-sm font-medium text-gray-900">{value}</dd>
                </div>
              ))}
            </dl>

            {a.instructions && (
              <Section title="Instructions">
                <p className="whitespace-pre-line rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{a.instructions}</p>
              </Section>
            )}

            {!set && <p className="rounded-lg bg-gray-50 px-3 py-3 text-sm text-gray-600">The order no longer has this measurement. Please ask the shop.</p>}
            {set && (
              <>
                {/* Fabric first: the worker picks up the cloth before measuring. */}
                {set.fabrics.length > 0 && (
                  <Section title="Fabric">
                    <ul className="space-y-1 text-sm text-gray-700">
                      {set.fabrics.map((fabric, index) => (
                        <li key={`${fabric.code || fabric.source}-${index}`}>
                          {fabricText(fabric, set.fabrics.length === 1 ? a.pieces : fabric.pieces)}
                          {fabric.rolls.length > 0 && (
                            <span className="block text-xs text-gray-500">
                              {fabric.rolls.map((r) => `Roll ${r.rollNumber} (${r.rollSize} m): ${r.meters} m`).join(' · ')}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </Section>
                )}
                <Section title="Measurements">
                  {set.measurements.length === 0 ? <p className="text-sm text-gray-500">No measurements on the order.</p> : (
                    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {set.measurements.map((m, index) => (
                        <div key={`${m.name}-${index}`} className="rounded-lg border border-gray-200 px-3 py-2">
                          <dt className="break-words text-xs text-gray-500">{withCode(m.name, m.code)}</dt>
                          <dd className="break-words text-lg font-semibold text-gray-900">{m.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </Section>
                {set.description && <Section title="Note"><p className="whitespace-pre-line break-words text-sm text-gray-700">{set.description}</p></Section>}
                {set.embroideries.length > 0 && <Section title="Embroidery"><DesignList designs={set.embroideries} onPreview={setPreview} /></Section>}
                {set.makkhis.length > 0 && <Section title="Makkhi"><DesignList designs={set.makkhis} onPreview={setPreview} /></Section>}
              </>
            )}

            {data.steps.length > 0 && (
              <Section title="Steps for this cloth">
                <ol className="flex flex-wrap gap-2">
                  {data.steps.map((step, index) => (
                    <li key={`${step.name}-${index}`}>
                      <Badge variant={step.isMine ? 'blue' : 'gray'}>{index + 1}. {step.name}{step.isMine ? ' (you)' : ''}</Badge>
                    </li>
                  ))}
                </ol>
              </Section>
            )}

            {a.receipts.length > 0 && (
              <Section title={isOutHouse(a) ? 'Returned so far' : 'Done so far'}>
                <ul className="space-y-1 text-sm text-gray-700">
                  {a.receipts.map((r, index) => (
                    <li key={`${r.date}-${index}`}>{formatDay(r.date)} · {piecesText(r.pieces)}{r.note ? ` · ${r.note}` : ''}</li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        )}
      </Modal>
      {preview && <ImageGalleryModal images={preview.images} title={preview.name} onClose={() => setPreview(null)} />}
    </>
  );
};

export default MyWorkDetailsModal;
