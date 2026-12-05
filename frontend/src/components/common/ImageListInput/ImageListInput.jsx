import { useEffect, useId, useRef, useState } from 'react';

const PlusIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-6 w-6" aria-hidden="true">
    <path d="M10 4v12M4 10h12" strokeLinecap="round" />
  </svg>
);

const ArrowLeft = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5" aria-hidden="true">
    <path d="M12.5 4.5L7 10l5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const ArrowRight = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5" aria-hidden="true">
    <path d="M7.5 4.5L13 10l-5.5 5.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const RemoveIcon = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5" aria-hidden="true">
    <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
  </svg>
);

const iconButton = 'inline-flex h-6 w-6 items-center justify-center rounded bg-white/90 text-gray-700 shadow-sm hover:bg-white hover:text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-40';

// 'jpg' -> the MIME types the file picker should offer.
const MIME_BY_FORMAT = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif',
};

const extensionOf = (name) => {
  const dot = name.lastIndexOf('.');
  return dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
};

let keyCounter = 0;
const nextKey = () => `new-${Date.now()}-${keyCounter++}`;

/**
 * An ordered list of images for one record: thumbnails with move left / right
 * and remove, plus an "add" tile. The first image is the main one. New files
 * are only checked here (count, format, size) - they are uploaded when the
 * form is saved, and the server checks everything again.
 *
 * Items: { key, id?, url, file? } - `id` for an image already saved, `file`
 * for one picked now (url is then a temporary object URL owned by this
 * component; it is released when the image is removed or the component goes away).
 *
 * @param {Array} props.value
 * @param {(items: Array) => void} props.onChange
 * @param {number} props.maxImages - 0 = images not available
 * @param {number|null} props.maxSizeMB
 * @param {string[]} props.allowedFormats - e.g. ['jpg', 'png']
 * @param {string} [props.label]
 * @param {string} [props.error] - e.g. from the server
 * @param {boolean} [props.disabled]
 */
const ImageListInput = ({ value, onChange, maxImages, maxSizeMB, allowedFormats = [], label = 'Images', error = '', disabled = false }) => {
  const inputId = useId();
  const inputRef = useRef(null);
  const [pickError, setPickError] = useState('');

  // Release every temporary preview URL when the form closes.
  const valueRef = useRef(value);
  valueRef.current = value;
  useEffect(() => () => {
    valueRef.current.forEach((item) => {
      if (item.file) URL.revokeObjectURL(item.url);
    });
  }, []);

  const formats = allowedFormats.map((format) => format.toLowerCase());
  const accept = [...new Set(formats.flatMap((format) => [`.${format}`, MIME_BY_FORMAT[format]].filter(Boolean)))].join(',');
  const remaining = Math.max(maxImages - value.length, 0);
  const canAdd = !disabled && remaining > 0 && formats.length > 0 && !!maxSizeMB;

  const addFiles = (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    const problems = [];
    const accepted = [];
    files.forEach((file) => {
      if (accepted.length >= remaining) {
        problems.push(`Only ${maxImages} image(s) allowed - "${file.name}" was not added.`);
        return;
      }
      if (!formats.includes(extensionOf(file.name))) {
        problems.push(`"${file.name}": only ${formats.join(', ').toUpperCase()} images are allowed.`);
        return;
      }
      if (file.size === 0) {
        problems.push(`"${file.name}" is empty.`);
        return;
      }
      if (file.size > maxSizeMB * 1024 * 1024) {
        problems.push(`"${file.name}" is larger than ${maxSizeMB} MB.`);
        return;
      }
      accepted.push({ key: nextKey(), url: URL.createObjectURL(file), file });
    });
    setPickError(problems.join(' '));
    if (accepted.length > 0) onChange([...value, ...accepted]);
  };

  const remove = (index) => {
    const item = value[index];
    if (item.file) URL.revokeObjectURL(item.url);
    setPickError('');
    onChange(value.filter((unused, i) => i !== index));
  };

  const move = (index, step) => {
    const target = index + step;
    if (target < 0 || target >= value.length) return;
    const next = [...value];
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  const shownError = error || pickError;
  let hint;
  if (maxImages === 0) hint = 'Images are not available for your account - you can still save without them.';
  else if (!maxSizeMB || formats.length === 0) hint = 'Image uploads are not set up for your account yet - you can still save without images.';
  else hint = `Up to ${maxImages} image(s), ${formats.join(', ').toUpperCase()}, max ${maxSizeMB} MB each. The first image is the main one.`;

  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <label htmlFor={inputId} className="block text-sm font-medium text-gray-700">{label}</label>
        {maxImages > 0 && <span className="text-xs text-gray-500">{value.length} / {maxImages}</span>}
      </div>

      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {value.map((item, index) => (
          <li key={item.key} className="group relative aspect-square overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
            <img src={item.url} alt={`Image ${index + 1}`} className="h-full w-full object-cover" loading="lazy" />
            {index === 0 && (
              <span className="absolute left-1 top-1 rounded bg-blue-600 px-1.5 py-0.5 text-[10px] font-medium text-white">Main</span>
            )}
            {item.file && (
              <span className="absolute right-1 top-1 rounded bg-gray-900/70 px-1.5 py-0.5 text-[10px] text-white">New</span>
            )}
            <div className="absolute inset-x-1 bottom-1 flex justify-between">
              <div className="flex gap-1">
                <button type="button" className={iconButton} disabled={disabled || index === 0} onClick={() => move(index, -1)} aria-label={`Move image ${index + 1} left`} title="Move left">
                  <ArrowLeft />
                </button>
                <button type="button" className={iconButton} disabled={disabled || index === value.length - 1} onClick={() => move(index, 1)} aria-label={`Move image ${index + 1} right`} title="Move right">
                  <ArrowRight />
                </button>
              </div>
              <button type="button" className={`${iconButton} text-red-600 hover:text-red-700`} disabled={disabled} onClick={() => remove(index)} aria-label={`Remove image ${index + 1}`} title="Remove">
                <RemoveIcon />
              </button>
            </div>
          </li>
        ))}
        {canAdd && (
          <li className="aspect-square">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex h-full w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-gray-300 text-gray-500 transition-colors hover:border-blue-400 hover:text-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <PlusIcon />
              <span className="text-xs">Add image</span>
            </button>
          </li>
        )}
      </ul>

      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept={accept}
        multiple={remaining > 1}
        className="sr-only"
        tabIndex={-1}
        disabled={!canAdd}
        onChange={(e) => {
          addFiles(e.target.files);
          // Picking the same file again must fire onChange again.
          e.target.value = '';
        }}
      />

      {shownError ? <p className="mt-1 text-sm text-red-600">{shownError}</p> : <p className="mt-1 text-xs text-gray-500">{hint}</p>}
    </div>
  );
};

export default ImageListInput;
