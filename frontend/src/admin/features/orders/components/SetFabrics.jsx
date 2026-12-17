import { memo, useCallback, useMemo, useState } from 'react';
import Dropdown from '../../../../components/common/DropDown/Dropdown';
import InputField from '../../../../components/common/InputField/InputField';
import Button from '../../../../components/common/Buttons/Button';
import Tooltip from '../../../../components/common/Tooltip/Tooltip';
import SegmentedControl from '../../../../components/common/SegmentedControl';
import { DeleteIcon } from '../../../../components/common/tables/actionIcons';
import { formatNumber } from '../../../../utils/number';
import { formatPrice } from '../../../../utils/price';
import { formatAmount } from '../orderForm';
import {
  FABRIC_SOURCES,
  createFabricLine,
  fabricPieces,
  lineTotalMeters,
  lineCents,
  pickedMeters,
  sanitizeMeters,
  broughtMeters,
  sanitizePieces,
} from '../orderFabrics';
import RollPickerModal from './RollPickerModal';
import { PART_COLORS } from '../orderColors';

const SOURCE_OPTIONS = [
  { value: FABRIC_SOURCES.shop, label: 'Shop fabric' },
  { value: FABRIC_SOURCES.customer, label: "Customer's fabric" },
];

const PlusIcon = () => (
  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
  </svg>
);

// The customer's cloth: what they brought against what the pieces need.
const CustomerFabricNote = ({ line, total }) => {
  const cloth = broughtMeters(line);
  if (cloth && cloth.needed !== null) {
    const short = cloth.left < 0;
    return (
      <span className={short ? 'font-medium text-amber-700' : ''}>
        {line.pieces} × {formatNumber(Number(line.metersPerPiece))} m = <span className="font-semibold">{formatNumber(cloth.needed)} m needed</span>
        {' · '}{formatNumber(cloth.brought)} m brought{' · '}
        <span className="font-semibold">{short ? `${formatNumber(-cloth.left)} m short` : `${formatNumber(cloth.left)} m left over`}</span>
      </span>
    );
  }
  return <>The customer brings this cloth - no charge, nothing taken from stock{total !== null ? <> · {formatNumber(total)} m needed in all</> : null}.</>;
};

// One fabric row: where the cloth comes from, the fabric (shop), pieces,
// meters for one piece, its total / amount, and (stock kept) its rolls.
const FabricLineRow = ({
  line, index, errors, fabricCatalog, fabricOptions, limits, canRemove, idPrefix, onChange, onRemove, onPickRolls,
}) => {
  const isShop = line.source === FABRIC_SOURCES.shop;
  const fabric = isShop ? fabricCatalog.byId.get(line.fabricId) : null;
  const total = lineTotalMeters(line);
  const cents = lineCents(line, fabricCatalog);
  const set = (patch) => onChange(line.id, patch);

  return (
    <li id={idPrefix} className={`rounded-lg border p-3 ${PART_COLORS.fabric.line}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`text-xs font-semibold uppercase tracking-wide ${PART_COLORS.fabric.lineLabel}`}>Fabric {index + 1}</span>
          {fabricCatalog.on && (
            <SegmentedControl
              ariaLabel={`Where fabric ${index + 1} comes from`}
              options={SOURCE_OPTIONS}
              value={line.source}
              onChange={(source) => set({ source, fabricId: '', metersBrought: '', rolls: [] })}
            />
          )}
        </div>
        {canRemove && (
          <Tooltip content={`Remove fabric ${index + 1}`} portal>
            <Button variant="ghost" size="xs" isIconOnly ariaLabel={`Remove fabric ${index + 1}`} onClick={() => onRemove(line.id)}>
              <DeleteIcon />
            </Button>
          </Tooltip>
        )}
      </div>

      <div className={`mt-3 grid grid-cols-2 gap-3 ${isShop ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
        {isShop && (
          <div className="col-span-2">
            <Dropdown
              id={`${idPrefix}-fabric`}
              label="Fabric"
              required
              searchable
              options={fabricOptions}
              value={line.fabricId}
              placeholder="Select fabric"
              error={errors.fabricId}
              onChange={(fabricId) => set({ fabricId: fabricId || '', rolls: [] })}
              renderOption={(option) => (
                <span className="flex min-w-0 flex-col">
                  <span className="truncate">{option.label}</span>
                  <span className="truncate text-xs text-gray-500">{option.meta}</span>
                </span>
              )}
            />
          </div>
        )}
        <InputField
          id={`${idPrefix}-pieces`}
          name={`${idPrefix}-pieces`}
          label="Pieces"
          required
          inputMode="numeric"
          autoComplete="off"
          value={line.pieces}
          error={errors.pieces || ''}
          onChange={(e) => set({ pieces: sanitizePieces(e.target.value, limits) })}
          className="w-full min-w-0"
        />
        <InputField
          id={`${idPrefix}-meters`}
          name={`${idPrefix}-meters`}
          label={isShop ? 'Meters for one piece' : 'Meters for one piece (optional)'}
          required={isShop}
          inputMode="decimal"
          autoComplete="off"
          placeholder="e.g. 2.5"
          value={line.metersPerPiece}
          error={errors.metersPerPiece || ''}
          onChange={(e) => set({ metersPerPiece: sanitizeMeters(e.target.value) })}
          className="w-full min-w-0"
        />
        {!isShop && (
          <div className="col-span-2 md:col-span-1">
            <InputField
              id={`${idPrefix}-brought`}
              name={`${idPrefix}-brought`}
              label="Meters customer brought (optional)"
              inputMode="decimal"
              autoComplete="off"
              placeholder="e.g. 50"
              value={line.metersBrought}
              error={errors.metersBrought || ''}
              onChange={(e) => set({ metersBrought: sanitizeMeters(e.target.value) })}
              className="w-full min-w-0"
            />
          </div>
        )}
      </div>

      <p className="mt-2 text-xs text-gray-600 tabular-nums">
        {isShop ? (
          fabric && total !== null
            ? <>{line.pieces} × {formatNumber(Number(line.metersPerPiece))} m = <span className="font-semibold text-gray-900">{formatNumber(total)} m</span> × {formatPrice(fabric.pricePerMeter) || 0} per m = <span className="font-semibold text-gray-900">{formatAmount(cents)}</span></>
            : 'Pick the fabric and the meters for one piece to see its amount.'
        ) : (
          <CustomerFabricNote line={line} total={total} />
        )}
      </p>

      {isShop && fabricCatalog.stockTracked && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {line.rolls.map((roll) => (
            <span key={roll.rollId} className="rounded-md border border-sky-200 bg-white px-2 py-0.5 text-xs tabular-nums text-gray-700">
              <span className="font-mono font-semibold">#{roll.rollNumber}</span> · {formatNumber(Number(roll.meters))} m
            </span>
          ))}
          <Button
            variant="outline"
            size="xs"
            disabled={!fabric || total === null}
            onClick={() => onPickRolls(line)}
          >
            {line.rolls.length ? 'Change rolls' : 'Pick rolls'}
          </Button>
          {line.rolls.length > 0 && !errors.rolls && total !== null && (
            <span className="text-xs text-green-700">{formatNumber(pickedMeters(line))} m picked</span>
          )}
        </div>
      )}
      {errors.rolls && <p className="mt-1 text-xs text-red-600" role="alert">{errors.rolls}</p>}
    </li>
  );
};

/**
 * The fabrics of one measurement set: one row per fabric (shop fabric or the
 * customer's own), whose pieces add up to the set's quantity. With one row
 * its pieces follow the set's quantity; "Add another fabric" splits them
 * (e.g. 5 of 10 in fabric 1, 2 in fabric 2, 3 in fabric 3).
 * Without Fabric Master (fabricCatalog.on false) only the customer's own
 * cloth can be noted, and it is optional.
 *
 * @param {Array} props.lines - FabricLine[] (orderFabrics.js)
 * @param {number} props.quantity - the set's pieces
 * @param {{ set?, lines }} props.errors - validateFabrics' result
 * @param {{ on, stockTracked, items, byId }} props.fabricCatalog
 * @param {Object} props.limits
 * @param {(lines) => void} props.onChange
 * @param {(fabricId) => Promise<Array>} props.loadRolls
 * @param {(lineId) => Map<string, number>} props.getRollUsage - what OTHER rows take from each roll
 * @param {string} props.idPrefix
 */
const SetFabrics = ({ lines, quantity, errors, fabricCatalog, limits, onChange, loadRolls, getRollUsage, idPrefix }) => {
  // { line, usedElsewhere } while the roll picker is open.
  const [picking, setPicking] = useState(null);
  const fabricOptions = useMemo(() => fabricCatalog.items.map((fabric) => ({
    value: fabric._id,
    label: `${fabric.name} (${fabric.code})`,
    meta: [
      `${formatPrice(fabric.pricePerMeter) || 0} per m`,
      fabricCatalog.stockTracked ? `${formatNumber(fabric.totalMeters)} m in stock` : null,
    ].filter(Boolean).join(' · '),
  })), [fabricCatalog]);
  const covered = fabricPieces(lines);
  const canAdd = lines.length < limits.fabricLinesMax;

  const changeLine = useCallback((lineId, patch) => {
    onChange(lines.map((line) => (line.id === lineId ? { ...line, ...patch } : line)));
  }, [lines, onChange]);

  const removeLine = (lineId) => {
    const next = lines.filter((line) => line.id !== lineId);
    // Back to one row: it takes every piece again.
    onChange(fabricCatalog.on && next.length === 1 ? [{ ...next[0], pieces: String(quantity) }] : next);
  };

  const addLine = () => {
    const left = Math.max(quantity - covered, 0);
    onChange([...lines, createFabricLine(fabricCatalog.on ? FABRIC_SOURCES.shop : FABRIC_SOURCES.customer, left > 0 ? String(left) : '')]);
  };

  const pickingLoader = useCallback(
    () => (picking ? loadRolls(picking.line.fabricId) : Promise.resolve([])),
    [picking, loadRolls]
  );

  return (
    <div id={idPrefix} className={`rounded-lg border border-dashed p-3 ${PART_COLORS.fabric.panel}`}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className={`text-sm font-semibold ${PART_COLORS.fabric.title}`}>
          Fabric
          <span className={`font-normal ${covered === quantity || (!fabricCatalog.on && covered < quantity) ? 'text-gray-500' : 'text-amber-700'}`}> · {covered} of {quantity} piece{quantity === 1 ? '' : 's'}</span>
        </p>
        <Button variant="ghost" size="sm" leftIcon={<PlusIcon />} onClick={addLine} disabled={!canAdd}>
          {fabricCatalog.on ? 'Add another fabric' : "Add customer's fabric"}
        </Button>
      </div>

      {lines.length === 0 ? (
        <p className="text-xs text-gray-500">{fabricCatalog.on ? 'No fabric chosen yet.' : 'If the customer brings their own cloth, add its meters here (optional).'}</p>
      ) : (
        <ul className="space-y-2">
          {lines.map((line, index) => (
            <FabricLineRow
              key={line.id}
              line={line}
              index={index}
              errors={errors?.lines?.[line.id] || {}}
              fabricCatalog={fabricCatalog}
              fabricOptions={fabricOptions}
              limits={limits}
              canRemove={lines.length > 1 || !fabricCatalog.on}
              idPrefix={`${idPrefix}-${line.id}`}
              onChange={changeLine}
              onRemove={removeLine}
              onPickRolls={(target) => setPicking({ line: target, usedElsewhere: getRollUsage(target.id) })}
            />
          ))}
        </ul>
      )}
      {errors?.set && <p className="mt-2 text-sm text-red-600" role="alert">{errors.set}</p>}

      {picking && (
        <RollPickerModal
          fabric={fabricCatalog.byId.get(picking.line.fabricId)}
          neededMeters={lineTotalMeters(picking.line)}
          value={picking.line.rolls}
          loadRolls={pickingLoader}
          usedElsewhere={picking.usedElsewhere}
          maxRolls={limits.rollsPerFabricMax}
          onSave={(rolls) => {
            changeLine(picking.line.id, { rolls });
            setPicking(null);
          }}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
};

export default memo(SetFabrics);
