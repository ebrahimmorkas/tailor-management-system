// Fabric rows of a measurement set (pure helpers, no React).
//
// Every piece of a set is cut from exactly one fabric, so a set's rows'
// pieces add up to its quantity:
//   FabricLine: {
//     id:             string - stable key for this screen only
//     source:         'shop' | 'customer'
//     fabricId:       string - shop: a Fabric Master fabric ('' = not picked)
//     pieces:         string - whole number
//     metersPerPiece: string - meters for ONE piece; shop: required,
//                              customer: optional (for reference only)
//     metersBrought:  string - customer: meters of their cloth they brought
//                              (optional; compared with what is needed)
//     rolls:          Array<{ rollId, rollNumber, rollSize, meters: string }>
//                     - shop, while stock is tracked: what is cut from which
//                       roll; their meters add up to pieces x metersPerPiece
//   }
// Price: shop row = pieces x metersPerPiece x the fabric's price per meter;
// the customer's own fabric is free.
//
// fabricCatalog: { on, stockTracked, items, byId } - on = the vendor has
// Fabric Master (every piece needs a fabric); off = only the customer's own
// cloth can be noted, for some or all pieces, or not at all. stockTracked =
// rolls are picked and cut when the order is saved.

import { sanitizeDecimalInput, decimalTextToNumber, formatNumber } from '../../../utils/number';
import { priceToCents } from '../../../utils/price';

export const FABRIC_SOURCES = Object.freeze({ shop: 'shop', customer: 'customer' });

let lineSequence = 0;
const nextLineId = () => {
  lineSequence += 1;
  return `fabric-${lineSequence}`;
};

const WHOLE = /^\d+$/;
const round2 = (value) => Math.round(value * 100) / 100;
const EPSILON = 1e-6;

/** A fabric row for `pieces` pieces (text). */
export const createFabricLine = (source = FABRIC_SOURCES.shop, pieces = '1') => ({
  id: nextLineId(),
  source,
  fabricId: '',
  pieces,
  metersPerPiece: '',
  metersBrought: '',
  rolls: [],
});

const savedMeters = (value) => (value === null || value === undefined ? '' : String(value));

/**
 * A fabric row as a saved order has it (see the backend's order-for-edit):
 * { source, fabricId, pieces, metersPerPiece, rolls: [{ rollId, rollNumber, rollSize, meters }] }.
 */
export const fabricLineFromSaved = (line) => ({
  id: nextLineId(),
  source: line.source,
  fabricId: line.fabricId || '',
  pieces: String(line.pieces),
  metersPerPiece: savedMeters(line.metersPerPiece),
  metersBrought: savedMeters(line.metersBrought),
  rolls: (line.rolls || []).map((roll) => ({
    rollId: roll.rollId, rollNumber: roll.rollNumber, rollSize: roll.rollSize, meters: String(roll.meters),
  })),
});

/**
 * A copy of the rows for another set: same fabrics / pieces / meters. Rolls
 * are picked again, and the meters brought are not counted twice.
 */
export const copyFabricLines = (lines) => lines.map((line) => ({ ...line, id: nextLineId(), metersBrought: '', rolls: [] }));

/**
 * The rows' pieces made to add up to `quantity` (e.g. fabric copied from an
 * order with a different quantity): one row takes every piece; with fewer
 * pieces the rows are filled in order (rows left with none are dropped);
 * with more, the extra pieces go to the first row. Rows that already add up,
 * or an invalid quantity, are left as they are.
 */
export const fitFabricPieces = (lines, quantity) => {
  const total = Number(quantity);
  if (!Number.isInteger(total) || total < 1 || lines.length === 0 || fabricPieces(lines) === total) return lines;
  if (lines.length === 1) return [{ ...lines[0], pieces: String(total) }];
  const covered = fabricPieces(lines);
  if (covered < total) {
    return lines.map((line, index) => (index === 0 ? { ...line, pieces: String(piecesOf(line) + total - covered) } : line));
  }
  let left = total;
  return lines.reduce((kept, line) => {
    const pieces = Math.min(piecesOf(line), left);
    left -= pieces;
    if (pieces > 0) kept.push({ ...line, pieces: String(pieces) });
    return kept;
  }, []);
};

/** Meters as typed: digits and one dot, 2 decimals. */
export const sanitizeMeters = (text) => sanitizeDecimalInput(text, { decimals: 2, maxWholeDigits: 4 });

/** Whole pieces as typed. */
export const sanitizePieces = (text, limits) => text.replace(/\D/g, '').slice(0, String(limits.quantityMax).length);

const piecesOf = (line) => (WHOLE.test(line.pieces) ? Number(line.pieces) : 0);
const metersOf = (text) => {
  const value = decimalTextToNumber(text, 2);
  return value !== null && value > 0 ? value : null;
};

/** Pieces the rows cover (invalid ones count as 0). */
export const fabricPieces = (lines) => lines.reduce((sum, line) => sum + piecesOf(line), 0);

/** pieces x meters for one piece, or null while either is missing. */
export const lineTotalMeters = (line) => {
  const perPiece = metersOf(line.metersPerPiece);
  const pieces = piecesOf(line);
  return perPiece === null || pieces === 0 ? null : round2(pieces * perPiece);
};

/**
 * The customer's cloth against what its pieces need:
 * { brought, needed, left } - needed / left null while the meters for one
 * piece are missing, left below 0 = short. null when nothing was entered.
 */
export const broughtMeters = (line) => {
  if (line.source !== FABRIC_SOURCES.customer) return null;
  const brought = metersOf(line.metersBrought);
  if (brought === null) return null;
  const needed = lineTotalMeters(line);
  return { brought, needed, left: needed === null ? null : round2(brought - needed) };
};

/** Meters picked from the rolls. */
export const pickedMeters = (line) => round2(line.rolls.reduce((sum, roll) => sum + (decimalTextToNumber(roll.meters, 2) || 0), 0));

/** A shop row's amount in cents (same rounding as the server). */
export const lineCents = (line, fabricCatalog) => {
  if (line.source !== FABRIC_SOURCES.shop) return 0;
  const fabric = fabricCatalog?.byId.get(line.fabricId);
  const total = lineTotalMeters(line);
  if (!fabric || total === null) return 0;
  return Math.round(total * (priceToCents(fabric.pricePerMeter) ?? 0));
};

/** The fabric share of a set, in cents. */
export const setFabricCents = (set, fabricCatalog) => {
  if (!fabricCatalog?.on) return 0;
  return set.fabrics.reduce((sum, line) => sum + lineCents(line, fabricCatalog), 0);
};

/**
 * Problems with a set's fabrics:
 *   { set?: string, lines: { [lineId]: { fabricId?, pieces?, metersPerPiece?, metersBrought?, rolls? } } }
 * nothing to fix = { lines: {} }.
 */
export const validateFabrics = (set, quantity, limits, fabricCatalog) => {
  const result = { lines: {} };
  if (!fabricCatalog) return result;
  const lines = set.fabrics;
  if (lines.length === 0) {
    if (!fabricCatalog.on) return result;
    result.set = 'Choose the fabric for its pieces.';
    return result;
  }
  if (lines.length > limits.fabricLinesMax) result.set = `At most ${limits.fabricLinesMax} fabrics per measurement.`;

  lines.forEach((line) => {
    const errors = {};
    const pieces = piecesOf(line);
    if (!line.pieces) errors.pieces = 'Required.';
    else if (pieces < 1) errors.pieces = 'At least 1.';

    const perPieceText = line.metersPerPiece.trim();
    const perPiece = metersOf(perPieceText);
    if (perPieceText && perPiece === null) errors.metersPerPiece = 'More than 0, up to 2 decimals.';
    else if (perPiece !== null && perPiece > limits.metersPerPieceMax) errors.metersPerPiece = `At most ${limits.metersPerPieceMax} m.`;

    if (line.source === FABRIC_SOURCES.customer && line.metersBrought.trim()) {
      const brought = metersOf(line.metersBrought);
      if (brought === null) errors.metersBrought = 'More than 0, up to 2 decimals.';
      else if (brought > limits.metersBroughtMax) errors.metersBrought = `At most ${limits.metersBroughtMax} m.`;
    }

    if (line.source === FABRIC_SOURCES.shop) {
      const fabric = fabricCatalog.byId.get(line.fabricId);
      if (!line.fabricId) errors.fabricId = 'Pick a fabric.';
      else if (!fabric) errors.fabricId = 'This fabric is no longer active - pick another.';
      if (!perPieceText) errors.metersPerPiece = 'Required.';

      const total = lineTotalMeters(line);
      if (fabricCatalog.stockTracked && fabric && total !== null && !errors.metersPerPiece) {
        const picked = pickedMeters(line);
        if (line.rolls.length === 0) errors.rolls = `Pick the rolls for ${formatNumber(total)} m.`;
        else if (line.rolls.length > limits.rollsPerFabricMax) errors.rolls = `At most ${limits.rollsPerFabricMax} rolls.`;
        else if (line.rolls.some((roll) => !metersOf(roll.meters))) errors.rolls = 'Every picked roll needs its meters.';
        else if (Math.abs(picked - total) > EPSILON) {
          errors.rolls = `${formatNumber(total)} m needed, ${formatNumber(picked)} m picked from the rolls.`;
        }
      }
    }
    if (Object.keys(errors).length) result.lines[line.id] = errors;
  });

  const covered = fabricPieces(lines);
  if (!result.set && !fabricCatalog.on && covered > quantity) {
    result.set = `The customer's fabric covers ${covered} pieces, but this measurement has only ${quantity}.`;
  } else if (!result.set && fabricCatalog.on && covered !== quantity) {
    const plural = (n) => `${n} piece${n === 1 ? '' : 's'}`;
    result.set = `The fabric rows are for ${plural(covered)}, but this measurement has ${plural(quantity)} - change "Pieces" so they add up to ${quantity} (every piece needs exactly one fabric).`;
  }
  return result;
};

/** Whether the set's fabrics have something to fix. */
export const fabricsHaveErrors = (set, quantity, limits, fabricCatalog) => {
  const result = validateFabrics(set, quantity, limits, fabricCatalog);
  return !!result.set || Object.keys(result.lines).length > 0;
};

/**
 * Meters every OTHER row of the order cuts from each roll (rollId -> meters),
 * so a roll is never promised twice. sections: the page's form state.
 */
export const rollUsage = (sections, excludeLineId) => {
  const used = new Map();
  Object.values(sections).forEach((section) => Object.values(section.blocks).forEach((block) => block.sets.forEach((set) => {
    set.fabrics.forEach((line) => {
      if (line.id === excludeLineId || line.source !== FABRIC_SOURCES.shop) return;
      line.rolls.forEach((roll) => {
        const meters = decimalTextToNumber(roll.meters, 2) || 0;
        used.set(roll.rollId, round2((used.get(roll.rollId) || 0) + meters));
      });
    });
  })));
  return used;
};

/** A set's rows for the API (stock rolls only while stock is tracked). */
export const fabricLinesPayload = (lines, fabricCatalog) => lines.map((line) => (
  line.source === FABRIC_SOURCES.customer
    ? {
      source: FABRIC_SOURCES.customer,
      pieces: Number(line.pieces),
      metersPerPiece: metersOf(line.metersPerPiece),
      metersBrought: metersOf(line.metersBrought),
    }
    : {
      source: FABRIC_SOURCES.shop,
      fabricId: line.fabricId,
      pieces: Number(line.pieces),
      metersPerPiece: metersOf(line.metersPerPiece),
      rolls: fabricCatalog.stockTracked
        ? line.rolls.map((roll) => ({ rollId: roll.rollId, meters: decimalTextToNumber(roll.meters, 2) }))
        : [],
    }
));
