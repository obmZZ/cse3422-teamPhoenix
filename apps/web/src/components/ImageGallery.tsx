import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import type { PostImage } from '@qonnect/shared';
import styles from './ImageGallery.module.css';

interface ImageGalleryProps {
  images: PostImage[];
  title: string;
  /** Feed previews cap the collage at three images and expose a +N marker. */
  compact?: boolean;
}

/**
 * Deliberate single/multi-image layout with an accessible viewer. The feed
 * shows at most three images; the viewer always navigates the complete set.
 */
export function ImageGallery({ images, title, compact = false }: ImageGalleryProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const triggers = useRef<Array<HTMLButtonElement | null>>([]);
  const openFocus = useRef<HTMLButtonElement | null>(null);
  if (images.length === 0) return null;

  const shown = compact ? images.slice(0, 3) : images;
  const hiddenCount = images.length - shown.length;
  const layout = shown.length === 1 ? 'one' : shown.length === 2 ? 'two' : 'many';

  return (
    <>
      <div className={`${styles.grid} ${styles[layout]} ${compact ? styles.compact : ''}`}>
        {shown.map((image, index) => {
          const isLastPreview = index === shown.length - 1 && hiddenCount > 0;
          const alt = image.altText || `${title} — image ${index + 1}`;
          return (
            <button
              key={image.id}
              ref={(node) => {
                triggers.current[index] = node;
              }}
              type="button"
              className={styles.imageButton}
              onClick={() => {
                openFocus.current = triggers.current[index] ?? null;
                setOpenIndex(index);
              }}
              aria-label={`Open image ${index + 1} of ${images.length}: ${alt}`}
            >
              <img
                src={compact ? image.thumbUrl : image.url}
                alt={alt}
                width={image.width}
                height={image.height}
                loading="lazy"
                decoding="async"
                className={styles.image}
              />
              <span className={styles.expand} aria-hidden="true">
                <Expand size={14} />
              </span>
              {isLastPreview ? (
                <span className={styles.more} aria-hidden="true">
                  +{hiddenCount}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {openIndex !== null ? (
        <ImageLightbox
          images={images}
          title={title}
          index={openIndex}
          onIndex={setOpenIndex}
          onClose={() => setOpenIndex(null)}
          returnFocus={openFocus.current}
        />
      ) : null}
    </>
  );
}

function ImageLightbox({
  images,
  title,
  index,
  onIndex,
  onClose,
  returnFocus,
}: {
  images: PostImage[];
  title: string;
  index: number;
  onIndex: (value: number) => void;
  onClose: () => void;
  returnFocus: HTMLElement | null;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(returnFocus);
  // Keyboard handlers live for the lifetime of the viewer, so they read the
  // latest navigation state through refs instead of re-running the focus and
  // scroll-lock effect on every image change.
  const countRef = useRef(images.length);
  const indexRef = useRef(index);
  const onCloseRef = useRef(onClose);
  const onIndexRef = useRef(onIndex);
  countRef.current = images.length;
  indexRef.current = index;
  onCloseRef.current = onClose;
  onIndexRef.current = onIndex;
  returnFocusRef.current = returnFocus;

  useEffect(() => {
    previousFocus.current = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    const appRoot = document.getElementById('root');
    document.body.style.overflow = 'hidden';
    // Keep background content out of the tab order and away from assistive
    // technology while the portal viewer is open.
    appRoot?.setAttribute('inert', '');
    closeRef.current?.focus();

    function onKeyDown(event: KeyboardEvent) {
      const count = countRef.current;
      const current = indexRef.current;
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      } else if (event.key === 'ArrowRight' && count > 1) {
        event.preventDefault();
        onIndexRef.current((current + 1) % count);
      } else if (event.key === 'ArrowLeft' && count > 1) {
        event.preventDefault();
        onIndexRef.current((current - 1 + count) % count);
      } else if (event.key === 'Tab' && panelRef.current) {
        const focusable = panelRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        );
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (!first || !last) {
          event.preventDefault();
          panelRef.current.focus();
          return;
        }
        const activeInside = panelRef.current.contains(document.activeElement);
        if (event.shiftKey && (!activeInside || document.activeElement === first)) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (!activeInside || document.activeElement === last)) {
          event.preventDefault();
          first.focus();
        }
      }
    }

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      appRoot?.removeAttribute('inert');
      // Prefer the thumbnail that opened the viewer, even if the user
      // navigated to an image that has no visible trigger in compact mode.
      (returnFocusRef.current ?? previousFocus.current)?.focus();
    };
    // Mount-only: callbacks and navigation state are intentionally mirrored in
    // refs above so the original trigger receives focus when the viewer closes.
  }, []);

  const image = images[index];
  if (!image) return null;
  const alt = image.altText || `${title} — image ${index + 1}`;

  function go(delta: number) {
    onIndex((index + delta + images.length) % images.length);
  }

  return createPortal(
    <div
      ref={panelRef}
      className={styles.lightbox}
      role="dialog"
      aria-modal="true"
      aria-label={`Images from ${title}`}
      tabIndex={-1}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={styles.lightboxBar}>
        <span className={styles.counter} aria-live="polite">
          {index + 1} / {images.length}
        </span>
        <button
          ref={closeRef}
          type="button"
          className={styles.lightboxButton}
          onClick={onClose}
          aria-label="Close image viewer"
        >
          <X size={20} />
        </button>
      </div>

      <div className={styles.stage}>
        {images.length > 1 ? (
          <button
            type="button"
            className={`${styles.lightboxButton} ${styles.previous}`}
            onClick={() => go(-1)}
            aria-label="Previous image"
          >
            <ChevronLeft size={26} />
          </button>
        ) : null}
        <img src={image.url} alt={alt} className={styles.fullImage} />
        {images.length > 1 ? (
          <button
            type="button"
            className={`${styles.lightboxButton} ${styles.next}`}
            onClick={() => go(1)}
            aria-label="Next image"
          >
            <ChevronRight size={26} />
          </button>
        ) : null}
      </div>

      <p className={styles.caption}>{alt}</p>
    </div>,
    document.body,
  );
}
