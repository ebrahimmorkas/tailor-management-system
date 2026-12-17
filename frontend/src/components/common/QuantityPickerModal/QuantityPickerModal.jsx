import { useMemo, useState } from 'react';
import Modal from '../Modal/Modal';
import Button from '../Buttons/Button';
import Checkbox from '../Checkbox/Checkbox';
import InputField from '../InputField/InputField';
import SearchInput from '../SearchInput/SearchInput';
import ImageGalleryModal from '../ImageGalleryModal';
import SegmentedControl from '../SegmentedControl/SegmentedControl';

const QUANTITY_PATTERN = /^\d+$/;

/**
 * Pick any number of items from a list and give each a quantity, with an
 * optional cap on the quantities' total - e.g. "which designs, on how many of
 * the 5 pieces". The picks are edited as a draft and only handed back on Save.
 * Render it only while open (it starts its draft from `value` when mounted).
 *
 *   {open && (
 *     <QuantityPickerModal
 *       isOpen
 *       title="Embroidery for Measurement 1"
 *       items={[{ _id, name, code, description }]}
 *       value={[{ id, quantity: '2' }]}
 *       maxTotal={5}
 *       onSave={(picks) => ...}
 *       onClose={() => setOpen(false)}
 *     />
 *   )}
 *
 * @param {Object} props
 * @param {boolean} props.isOpen
 * @param {string} props.title
 * @param {Array<{ _id: string, name: string, code?: string, description?: string, images?: Array<{ _id?: string, url: string }> }>} props.items
 * @param {Array<{ id: string, quantity: string }>} props.value - current picks
 * @param {(picks: Array<{ id: string, quantity: string }>) => void} props.onSave - picks in list order
 * @param {Function} props.onClose
 * @param {number} [props.maxTotal] - the quantities may add up to at most this (none = no cap)
 * @param {number} [props.maxItems] - at most this many picks
 * @param {number} [props.quantityMax] - one pick's quantity cap (default 9999)
 * @param {string} [props.quantityLabel] - default "Quantity"
 * @param {string} [props.totalLabel] - noun for the total, default "pieces"
 * @param {string} [props.itemNoun] - used in messages, default "item"
 * @param {string} [props.emptyText] - when there are no items at all
 * @param {string} [props.description] - short line under the title
 * @param {string} [props.id] - prefix for the input ids
 * @param {boolean} [props.showImages=false] - show each item's first image as a
 *   thumbnail (a placeholder when it has none); clicking it opens all of the
 *   item's images full size
 * @param {(item: Object) => string} [props.getItemMeta] - one short extra line
 *   per item, e.g. its price ('' = nothing)
 * @param {Array<{ value: string, label: string }>} [props.filterOptions] - buttons
 *   that narrow the list (an "All" one is added), e.g. Hand / Machine
 * @param {(item: Object) => string} [props.getFilterValue] - the option an item
 *   belongs to; required with filterOptions
 */
const QuantityPickerModal = ({
  isOpen,
  title,
  items,
  value,
  onSave,
  onClose,
  maxTotal = null,
  maxItems = null,
  quantityMax = 9999,
  quantityLabel = 'Quantity',
  totalLabel = 'pieces',
  itemNoun = 'item',
  emptyText = 'Nothing to choose from yet.',
  description = '',
  id = 'quantity-picker',
  showImages = false,
  getItemMeta = null,
  filterOptions = null,
  getFilterValue = null,
}) => {
  // id -> quantity text, in the order they were ticked.
  const [draft, setDraft] = useState(() => new Map(value.map((pick) => [pick.id, pick.quantity])));
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const filtering = !!filterOptions?.length && !!getFilterValue;
  // The item whose images are open full size, or null.
  const [galleryItem, setGalleryItem] = useState(null);

  const visibleItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    const pool = filtering && filter !== 'all' ? items.filter((item) => getFilterValue(item) === filter) : items;
    if (!term) return pool;
    return pool.filter((item) => [item.name, item.code, item.description]
      .some((text) => text && text.toLowerCase().includes(term)));
  }, [items, search, filter, filtering, getFilterValue]);

  const quantityDigits = String(quantityMax).length;
  let total = 0;
  let invalid = false;
  draft.forEach((quantity) => {
    const valid = QUANTITY_PATTERN.test(quantity) && Number(quantity) >= 1 && Number(quantity) <= quantityMax;
    if (valid) total += Number(quantity);
    else invalid = true;
  });
  const overTotal = maxTotal !== null && total > maxTotal;
  const overItems = maxItems !== null && draft.size > maxItems;

  const toggle = (itemId, checked) => {
    setDraft((prev) => {
      const next = new Map(prev);
      if (!checked) {
        next.delete(itemId);
        return next;
      }
      // Start with the pieces still free (at least 1).
      let used = 0;
      prev.forEach((quantity) => { used += QUANTITY_PATTERN.test(quantity) ? Number(quantity) : 0; });
      const free = maxTotal === null ? 1 : maxTotal - used;
      next.set(itemId, String(Math.max(1, Math.min(free, quantityMax))));
      return next;
    });
  };

  const changeQuantity = (itemId, text) => {
    const digits = text.replace(/\D/g, '').slice(0, quantityDigits);
    setDraft((prev) => new Map(prev).set(itemId, digits));
  };

  const save = () => {
    if (invalid || overTotal || overItems) return;
    // Hand back in list order, so the chips read the same as the master.
    const order = new Map(items.map((item, index) => [item._id, index]));
    const picks = [...draft.entries()]
      .map(([pickId, quantity]) => ({ id: pickId, quantity }))
      .sort((a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity));
    onSave(picks);
  };

  let problem = '';
  if (invalid) problem = `Every chosen ${itemNoun} needs a ${quantityLabel.toLowerCase()} from 1 to ${quantityMax}.`;
  else if (overTotal) problem = `Only ${maxTotal} ${totalLabel} in total - remove some or lower the numbers.`;
  else if (overItems) problem = `Choose at most ${maxItems}.`;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={title}
      size="lg"
      footer={(
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className={`text-sm ${overTotal ? 'font-medium text-red-600' : 'text-gray-600'}`}>
            {maxTotal === null
              ? `${draft.size} chosen`
              : <>{draft.size} chosen · <span className="tabular-nums">{total}</span> of {maxTotal} {totalLabel}</>}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button onClick={save} disabled={!!problem}>Save</Button>
          </div>
        </div>
      )}
    >
      <div className="space-y-3">
        {description && <p className="text-sm text-gray-600">{description}</p>}
        {items.length > 0 && (
          <SearchInput
            value={search}
            onChange={setSearch}
            placeholder="Search by name, code or description"
            ariaLabel="Search"
            matchCount={visibleItems.length}
            totalCount={items.length}
          />
        )}
        {filtering && items.length > 0 && (
          <SegmentedControl
            ariaLabel="Show"
            size="md"
            options={[{ value: 'all', label: 'All' }, ...filterOptions]}
            value={filter}
            onChange={setFilter}
          />
        )}
        {problem && <p className="text-sm text-red-600" role="alert">{problem}</p>}

        {items.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-300 px-4 py-6 text-center text-sm text-gray-500">{emptyText}</p>
        ) : visibleItems.length === 0 ? (
          <p className="px-1 py-4 text-center text-sm text-gray-500">{search.trim() ? `No ${itemNoun} matches “${search.trim()}”.` : `No ${itemNoun} of this kind.`}</p>
        ) : (
          <ul className="max-h-[50vh] divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
            {visibleItems.map((item) => {
              const checked = draft.has(item._id);
              const inputId = `${id}-${item._id}`;
              const label = item.code ? `${item.code} · ${item.name}` : item.name;
              const meta = getItemMeta ? getItemMeta(item) : '';
              const image = item.images?.[0];
              return (
                <li key={item._id} className={`flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between ${checked ? 'bg-blue-50/50' : ''}`}>
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {showImages && (image ? (
                      <button
                        type="button"
                        onClick={() => setGalleryItem(item)}
                        className="relative h-12 w-12 shrink-0 overflow-hidden rounded-md border border-gray-200 bg-gray-50 transition hover:ring-2 hover:ring-blue-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                        aria-label={`View images of ${item.name}`}
                        title="View full size"
                      >
                        <img src={image.url} alt="" className="h-full w-full object-cover" loading="lazy" />
                        {item.images.length > 1 && (
                          <span className="absolute bottom-0 right-0 rounded-tl bg-gray-900/70 px-1 text-[10px] text-white">+{item.images.length - 1}</span>
                        )}
                      </button>
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-dashed border-gray-200 text-center text-[10px] leading-tight text-gray-400">
                        No image
                      </span>
                    ))}
                    <div className="min-w-0 flex-1">
                      <Checkbox
                        id={`${inputId}-check`}
                        checked={checked}
                        onChange={(e) => toggle(item._id, e.target.checked)}
                        label={label}
                        description={item.description || ''}
                      />
                      {meta && <p className="mt-0.5 pl-7 text-xs font-medium tabular-nums text-gray-700">{meta}</p>}
                    </div>
                  </div>
                  {checked && (
                    <div className={`w-full sm:w-32 ${showImages ? 'pl-[3.75rem] sm:pl-0' : 'pl-7 sm:pl-0'}`}>
                      <InputField
                        id={`${inputId}-quantity`}
                        name={`${inputId}-quantity`}
                        label={quantityLabel}
                        inputMode="numeric"
                        autoComplete="off"
                        value={draft.get(item._id)}
                        maxLength={quantityDigits}
                        onChange={(e) => changeQuantity(item._id, e.target.value)}
                        className="w-full min-w-0"
                      />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {galleryItem && (
        <ImageGalleryModal
          images={galleryItem.images}
          title={galleryItem.code ? `${galleryItem.code} · ${galleryItem.name}` : galleryItem.name}
          onClose={() => setGalleryItem(null)}
        />
      )}
    </Modal>
  );
};

export default QuantityPickerModal;
