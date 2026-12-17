import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as api from '../api/ordersApi';
import useOrderActions from '../hooks/useOrderActions';
import DeleteOrderDialog from '../components/DeleteOrderDialog';
import { paymentMethodLabel } from '../orderPayment';
import { nameWithType } from '../../embroideryMaster/constants/embroideryType';
import { clothColorAt } from '../orderColors';
import Button from '../../../../components/common/Buttons/Button';
import Badge from '../../../../components/common/Badge/Badge';
import Breadcrumbs from '../../../../components/common/Breadcrumbs';
import Spinner from '../../../../components/common/Spinner/Spinner';
import EmptyState from '../../../../components/common/EmptyState/EmptyState';
import AccessState from '../../../../components/common/AccessState';
import { useModuleAccess } from '../../../modules/hooks/useModuleAccess';
import { stageOf } from '../../workAssignment/constants/workAssignment';
import { formatZonedDate, formatZonedDateTime } from '../../../../utils/zonedDate';
import { formatPrice } from '../../../../utils/price';
import { formatNumber } from '../../../../utils/number';
import OrderCustomerLabel, { orderCustomerText } from '../../../../components/common/OrderCustomerLabel';

const amountText = (value) => formatPrice(value) || '0';
const priceText = (value) => (value === null || value === undefined ? 'No price' : amountText(value));

// A label over a value - the order's summary cards.
const Fact = ({ label, children, emphasis = false }) => (
  <div className="min-w-0 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
    <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{label}</p>
    <div className={`mt-1 break-words ${emphasis ? 'text-xl font-semibold tabular-nums text-blue-700' : 'text-base font-medium text-gray-900'}`}>
      {children}
    </div>
  </div>
);

// "Stitching 2 x 450 = 900" style lines of a sub type's amount.
const AmountRow = ({ label, value, strong = false }) => (
  <div className="flex items-baseline justify-between gap-3">
    <dt className={strong ? 'font-medium text-gray-900' : 'text-gray-600'}>{label}</dt>
    <dd className={`tabular-nums ${strong ? 'font-semibold text-gray-900' : 'text-gray-800'}`}>{value}</dd>
  </div>
);

const TagList = ({ title, tags }) => (
  <div>
    <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">{title}</p>
    <ul className="space-y-1">
      {tags.map((tag, index) => (
        <li key={`${tag.name}-${index}`} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
          <span className="min-w-0 break-words text-gray-800">
            {nameWithType(tag.name, tag.embroideryType)}{tag.code && <span className="ml-1 font-mono text-xs text-gray-500">{tag.code}</span>}
          </span>
          <span className="tabular-nums text-gray-600">
            {tag.pieces} pc × {priceText(tag.price)} = <span className="font-medium text-gray-900">{amountText(tag.amount)}</span>
          </span>
        </li>
      ))}
    </ul>
  </div>
);

const FabricList = ({ fabrics }) => (
  <div>
    <p className="mb-1 text-xs font-medium uppercase tracking-wide text-gray-500">Fabric</p>
    <ul className="space-y-2">
      {fabrics.map((line, index) => (
        <li key={index} className="rounded-lg bg-gray-50 px-3 py-2 text-sm">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="min-w-0 break-words font-medium text-gray-900">
              {line.source === 'customer' ? "Customer's own fabric" : line.fabricName}
              {line.fabricCode && <span className="ml-1 font-mono text-xs font-normal text-gray-500">{line.fabricCode}</span>}
            </span>
            <span className="tabular-nums text-gray-900">{line.source === 'customer' ? 'No charge' : amountText(line.amount)}</span>
          </div>
          <p className="mt-0.5 text-xs text-gray-600">
            {line.pieces} pc
            {line.metersPerPiece !== null && ` × ${formatNumber(line.metersPerPiece)} m = ${formatNumber(line.totalMeters)} m`}
            {line.source === 'shop' && ` · ${priceText(line.pricePerMeter)} per m`}
          </p>
          {line.metersBrought !== null && (
            <p className="mt-0.5 text-xs text-gray-600">
              {formatNumber(line.metersBrought)} m brought by the customer
              {line.totalMeters !== null && (line.metersBrought < line.totalMeters
                ? <span className="font-medium text-amber-700"> · {formatNumber(line.totalMeters - line.metersBrought)} m short</span>
                : ` · ${formatNumber(line.metersBrought - line.totalMeters)} m left over`)}
            </p>
          )}
          {line.rolls.length > 0 && (
            <p className="mt-0.5 text-xs text-gray-500">
              Cut from {line.rolls.map((roll) => `#${roll.rollNumber} (${formatNumber(roll.meters)} m of ${formatNumber(roll.rollSize)} m)`).join(', ')}
            </p>
          )}
        </li>
      ))}
    </ul>
  </div>
);

const MeasurementSet = ({ set, index, include }) => (
  <div className="rounded-lg border border-gray-200 p-3 sm:p-4">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-sm font-semibold text-gray-900">Measurement {index + 1}</h4>
      <span className="text-sm text-gray-600">Qty <span className="font-semibold tabular-nums text-gray-900">{set.quantity}</span></span>
    </div>
    {set.measurements.length > 0 ? (
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3 lg:grid-cols-4">
        {set.measurements.map((m) => (
          <div key={`${m.name}-${m.code}`} className="min-w-0">
            <dt className="truncate text-xs text-gray-500" title={m.name}>{m.name}{m.code && ` (${m.code})`}</dt>
            <dd className="break-words text-sm font-medium text-gray-900">{m.value}</dd>
          </div>
        ))}
      </dl>
    ) : (
      <p className="text-sm text-gray-500">No measurements entered.</p>
    )}
    {set.description && (
      <p className="mt-3 whitespace-pre-line break-words rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-700">{set.description}</p>
    )}
    {(include.embroidery && set.embroideries.length > 0) || (include.makkhi && set.makkhis.length > 0) || set.fabrics.length > 0 ? (
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
        {include.embroidery && set.embroideries.length > 0 && <TagList title="Embroidery" tags={set.embroideries} />}
        {include.makkhi && set.makkhis.length > 0 && <TagList title="Makkhi" tags={set.makkhis} />}
        {set.fabrics.length > 0 && <FabricList fabrics={set.fabrics} />}
      </div>
    ) : null}
  </div>
);

const Block = ({ block, clothName, include }) => (
  <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold text-gray-900">
        {block.subTypeName ? <><span className="text-gray-500">Sub type ·</span> {block.subTypeName}</> : clothName}
      </h3>
      <span className="text-sm text-gray-600">
        {block.quantity} pc × {priceText(block.unitPrice)}
      </span>
    </div>
    <div className="space-y-3">
      {block.sets.map((set, index) => <MeasurementSet key={index} set={set} index={index} include={include} />)}
    </div>
    <dl className="space-y-1 rounded-lg bg-gray-50 px-3 py-2 text-sm">
      <AmountRow label="Stitching" value={amountText(block.stitchingAmount)} />
      {block.designsAmount > 0 && <AmountRow label="Embroidery / Makkhi" value={amountText(block.designsAmount)} />}
      {block.fabricAmount > 0 && <AmountRow label="Fabric" value={amountText(block.fabricAmount)} />}
      {block.amountOverridden && <AmountRow label="Calculated" value={amountText(block.calculatedAmount)} />}
      <AmountRow
        strong
        label={block.amountOverridden ? 'Amount (typed)' : 'Amount'}
        value={amountText(block.amount)}
      />
    </dl>
  </div>
);

/**
 * One order, read-only, exactly as saved (names and prices of the time):
 * customer, every cloth with its sub types, measurement sets, designs,
 * fabrics (and the rolls they were cut from) and amounts. Edit / activate /
 * deactivate / delete from here too, for users who may.
 *
 * @param {string} props.orderId - encoded id
 * @param {string} props.basePath - the Orders page URL
 */
const OrderDetailsPage = ({ orderId, basePath }) => {
  const access = useModuleAccess('ORDERS');
  const canSeeWork = useModuleAccess('WORK_ASSIGNMENT').can('view');
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const canView = access.can('view');

  const onDone = useCallback((action) => {
    if (action === 'delete') navigate(basePath);
    else setReloadKey((k) => k + 1);
  }, [navigate, basePath]);
  const actions = useOrderActions({ onDone });

  useEffect(() => {
    if (!canView) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setLoadError('');
    api.getOrder(orderId, controller.signal)
      .then((result) => {
        setOrder(result);
        setLoading(false);
      })
      .catch((err) => {
        if (err?.name === 'AbortError') return;
        setLoadError(err?.message || 'Could not load the order.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [canView, orderId, reloadKey]);

  if (!canView) {
    return (
      <AccessState
        variant="denied"
        description="You do not have permission to view orders. Please contact your administrator."
        className="max-w-3xl mx-auto p-6"
      />
    );
  }

  const crumbs = (
    <Breadcrumbs
      items={[
        { label: 'Orders', onClick: () => navigate(basePath) },
        { label: order ? orderCustomerText({ name: order.customer?.name, orderNumber: order.orderNumber }) : 'Order' },
      ]}
    />
  );

  if (loading && !order) {
    return (
      <div className="flex justify-center py-24">
        <Spinner size="lg" label="Loading the order" />
      </div>
    );
  }

  if (loadError || !order) {
    return (
      <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-4">
        {crumbs}
        <EmptyState
          title="Could not load the order"
          description={loadError || 'Something went wrong. Please try again.'}
          action={(
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="outline" onClick={() => navigate(basePath)}>All orders</Button>
              <Button onClick={() => setReloadKey((k) => k + 1)}>Try again</Button>
            </div>
          )}
        />
      </div>
    );
  }

  const { canWrite } = order;
  const canEdit = canWrite && access.can('edit');
  const canChangeStatus = canWrite && access.can('changeStatus');
  const canDelete = canWrite && access.can('delete');
  const busy = actions.busyId === order._id;
  const row = { _id: orderId, orderNumber: order.orderNumber, customer: order.customer, hasStockCuts: order.hasStockCuts };
  const { customer } = order;

  return (
    <div className="max-w-5xl mx-auto p-4 sm:p-6 space-y-4">
      {crumbs}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <OrderCustomerLabel
            as="h1"
            layout="stacked"
            size="lg"
            name={order.customer?.name}
            phone={order.customer?.phoneNumber}
            orderNumber={order.orderNumber}
          />
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge variant={order.status === 'A' ? 'green' : 'gray'} dot>{order.status === 'A' ? 'Active' : 'Inactive'}</Badge>
            <Badge variant={stageOf(order.workStage).badge}>{stageOf(order.workStage).label}</Badge>
          </div>
          <p className="mt-1 text-sm text-gray-500">Taken on {formatZonedDateTime(order.orderDate)}</p>
        </div>
        {(canSeeWork || canEdit || canChangeStatus || canDelete) && (
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
            {canSeeWork && (
              <Button variant="secondary" onClick={() => navigate(`${basePath}/${encodeURIComponent(orderId)}/work`)}>Work &amp; delivery</Button>
            )}
            {canEdit && <Button onClick={() => navigate(`${basePath}/${encodeURIComponent(orderId)}/edit`)} disabled={busy}>Edit</Button>}
            {canChangeStatus && (
              <Button variant="outline" onClick={() => actions.changeStatus(row, order.status === 'A' ? 'I' : 'A')} disabled={busy}>
                {order.status === 'A' ? 'Deactivate' : 'Activate'}
              </Button>
            )}
            {canDelete && <Button variant="danger" onClick={() => actions.requestDelete(row)} disabled={busy}>Delete</Button>}
          </div>
        )}
      </div>

      {!canWrite && (
        <p className="rounded-lg bg-yellow-50 px-4 py-2 text-sm text-yellow-800">Orders is read-only for your account.</p>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Fact label="Customer">
          {customer.name || (customer.billNumber ? `Bill ${customer.billNumber}` : <span className="text-gray-400">—</span>)}
          {(customer.phoneNumber || (customer.name && customer.billNumber)) && (
            <p className="text-sm font-normal text-gray-500">
              {[customer.phoneNumber, customer.name && customer.billNumber && `Bill ${customer.billNumber}`].filter(Boolean).join(' · ')}
            </p>
          )}
        </Fact>
        <Fact label="Order date">{formatZonedDate(order.orderDate)}</Fact>
        <Fact label="Delivery date">{order.deliveryDate ? formatZonedDate(order.deliveryDate) : '—'}</Fact>
        <Fact label="Total quantity"><span className="tabular-nums">{order.totalQuantity}</span></Fact>
        <Fact label="Grand total"><span className="tabular-nums">{amountText(order.totalAmount)}</span></Fact>
        <Fact label="Advance">
          <span className="tabular-nums">{amountText(order.payment.advance)}</span>
          {order.payment.advanceMethod && <p className="text-sm font-normal text-gray-500">{paymentMethodLabel(order.payment.advanceMethod)}</p>}
        </Fact>
        <Fact label="Remaining" emphasis>
          {amountText(order.payment.balance)}
          {order.payment.balanceMethod && <p className="text-sm font-normal text-gray-500">{paymentMethodLabel(order.payment.balanceMethod)}</p>}
        </Fact>
      </div>

      <div className="space-y-4">
        {order.items.map((item, index) => {
          const color = clothColorAt(index);
          const include = { embroidery: item.includeEmbroidery, makkhi: item.includeMakkhi };
          return (
            <section key={`${item.clothTypeName}-${index}`} className={`rounded-xl border border-gray-200 border-l-4 bg-white shadow-sm ${color.edge}`}>
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3 sm:px-5">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <h2 className="break-words text-base font-semibold text-gray-900">{item.clothTypeName}</h2>
                  {item.includeEmbroidery && <Badge variant="purple" size="sm">Embroidery</Badge>}
                  {item.includeMakkhi && <Badge variant="blue" size="sm">Makkhi</Badge>}
                </div>
                <span className="text-sm text-gray-600">
                  Qty <span className="font-semibold tabular-nums text-gray-900">{item.quantity}</span>
                  {' · '}
                  <span className="font-semibold tabular-nums text-gray-900">{amountText(item.subtotal)}</span>
                </span>
              </header>
              <div className="divide-y divide-gray-100">
                {item.blocks.map((block, blockIndex) => (
                  <div key={blockIndex} className="p-4 sm:p-5">
                    <Block block={block} clothName={item.clothTypeName} include={include} />
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      <div className="flex flex-col gap-1 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-600 shadow-sm sm:flex-row sm:flex-wrap sm:justify-between">
        <span>Taken by <span className="font-medium text-gray-900">{order.createdByName || '—'}</span> on {formatZonedDateTime(order.createdAt)}</span>
        {order.updatedByName && (
          <span>Last changed by <span className="font-medium text-gray-900">{order.updatedByName}</span> on {formatZonedDateTime(order.updatedAt)}</span>
        )}
      </div>

      <DeleteOrderDialog
        order={actions.pendingDelete}
        stockTracked={order.stockTracked}
        busy={actions.deleting}
        onConfirm={actions.confirmDelete}
        onCancel={actions.cancelDelete}
      />
    </div>
  );
};

export default OrderDetailsPage;
