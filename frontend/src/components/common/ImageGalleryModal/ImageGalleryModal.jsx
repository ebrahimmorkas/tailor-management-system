import { useEffect, useState } from 'react';
import Modal from '../Modal/Modal';

const navButton = 'inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/90 text-gray-800 shadow hover:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-30';

/**
 * Full-size view of a record's images, with previous / next (buttons, arrow
 * keys and the thumbnail strip).
 *
 * @param {Array<{ _id?: string, url: string }>} props.images
 * @param {number} [props.startIndex]
 * @param {string} props.title - e.g. the record's name
 * @param {Function} props.onClose
 */
const ImageGalleryModal = ({ images, startIndex = 0, title, onClose }) => {
  const [index, setIndex] = useState(startIndex);
  const count = images.length;
  const current = images[index];

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowLeft') setIndex((i) => Math.max(i - 1, 0));
      if (e.key === 'ArrowRight') setIndex((i) => Math.min(i + 1, count - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [count]);

  if (!current) return null;

  return (
    <Modal isOpen onClose={onClose} title={count > 1 ? `${title} (${index + 1} of ${count})` : title} size="xl">
      <div className="space-y-3">
        <div className="relative flex items-center justify-center rounded-lg bg-gray-100" style={{ minHeight: '16rem' }}>
          <img src={current.url} alt={`${title} - image ${index + 1}`} className="max-h-[65vh] w-auto max-w-full object-contain" />
          {count > 1 && (
            <>
              <button type="button" className={`${navButton} absolute left-2 top-1/2 -translate-y-1/2`} onClick={() => setIndex(index - 1)} disabled={index === 0} aria-label="Previous image">
                ‹
              </button>
              <button type="button" className={`${navButton} absolute right-2 top-1/2 -translate-y-1/2`} onClick={() => setIndex(index + 1)} disabled={index === count - 1} aria-label="Next image">
                ›
              </button>
            </>
          )}
        </div>
        {count > 1 && (
          <div className="flex flex-wrap justify-center gap-2">
            {images.map((image, i) => (
              <button
                key={image._id || image.url}
                type="button"
                onClick={() => setIndex(i)}
                className={`h-14 w-14 overflow-hidden rounded-md border-2 focus:outline-none focus:ring-2 focus:ring-blue-500 ${i === index ? 'border-blue-600' : 'border-transparent opacity-70 hover:opacity-100'}`}
                aria-label={`Show image ${i + 1}`}
                aria-current={i === index}
              >
                <img src={image.url} alt="" className="h-full w-full object-cover" loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default ImageGalleryModal;
