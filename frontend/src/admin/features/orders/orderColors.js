// One colour per cloth on the Create Order screen (by its place, repeating
// after the last), so a cloth and its sub types are easy to tell apart:
//   dot / edge      - the cloth: numbered circle and its left edge
//   subEdge / subBg - its sub types: a lighter edge and tint
//   subPill         - the "Sub type" label on each sub type
// Full class names only (Tailwind keeps just the classes it can find).
export const CLOTH_COLORS = Object.freeze([
  Object.freeze({ dot: 'bg-blue-600', edge: 'border-l-blue-500', subEdge: 'border-l-blue-300', subBg: 'bg-blue-50/70', subPill: 'bg-blue-100 text-blue-800' }),
  Object.freeze({ dot: 'bg-emerald-600', edge: 'border-l-emerald-500', subEdge: 'border-l-emerald-300', subBg: 'bg-emerald-50/70', subPill: 'bg-emerald-100 text-emerald-800' }),
  Object.freeze({ dot: 'bg-amber-500', edge: 'border-l-amber-500', subEdge: 'border-l-amber-300', subBg: 'bg-amber-50/70', subPill: 'bg-amber-100 text-amber-800' }),
  Object.freeze({ dot: 'bg-rose-600', edge: 'border-l-rose-500', subEdge: 'border-l-rose-300', subBg: 'bg-rose-50/70', subPill: 'bg-rose-100 text-rose-800' }),
  Object.freeze({ dot: 'bg-violet-600', edge: 'border-l-violet-500', subEdge: 'border-l-violet-300', subBg: 'bg-violet-50/70', subPill: 'bg-violet-100 text-violet-800' }),
  Object.freeze({ dot: 'bg-cyan-600', edge: 'border-l-cyan-500', subEdge: 'border-l-cyan-300', subBg: 'bg-cyan-50/70', subPill: 'bg-cyan-100 text-cyan-800' }),
  Object.freeze({ dot: 'bg-orange-600', edge: 'border-l-orange-500', subEdge: 'border-l-orange-300', subBg: 'bg-orange-50/70', subPill: 'bg-orange-100 text-orange-800' }),
  Object.freeze({ dot: 'bg-teal-600', edge: 'border-l-teal-500', subEdge: 'border-l-teal-300', subBg: 'bg-teal-50/70', subPill: 'bg-teal-100 text-teal-800' }),
]);

// Measurements (the third level) are always neutral slate - never a cloth
// colour - so they never read as a cloth or a sub type: a slate edge, a
// numbered slate square and a plain white card.
export const MEASUREMENT_COLOR = Object.freeze({
  edge: 'border-l-slate-500',
  number: 'bg-slate-600 text-white',
  card: 'bg-white',
});

/** The colour of the cloth at this 0-based place. */
export const clothColorAt = (index) => CLOTH_COLORS[index % CLOTH_COLORS.length];

// The Fabric, Embroidery and Makkhi panels inside a measurement each get
// their own tint, so the three never look alike: Fabric sky (cool),
// Embroidery amber (warm), Makkhi green. Embroidery and Makkhi match their
// chips (Badge yellow / green).
//   panel - the panel's border and background
//   title - its heading
//   line / lineLabel - Fabric only: each "Fabric 1, 2, ..." card inside it,
//                      a shade deeper than the panel (its inputs stay white)
export const PART_COLORS = Object.freeze({
  fabric: Object.freeze({
    panel: 'border-sky-300 bg-sky-50',
    title: 'text-sky-900',
    line: 'border-sky-200 bg-sky-100/70',
    lineLabel: 'text-sky-800',
  }),
  embroidery: Object.freeze({ panel: 'border-amber-300 bg-amber-50', title: 'text-amber-900' }),
  makkhi: Object.freeze({ panel: 'border-green-300 bg-green-50', title: 'text-green-900' }),
});
