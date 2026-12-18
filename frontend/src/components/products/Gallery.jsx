import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';
import { Img } from '../common/ui';
import { cx } from '../../utils';

/** Images of ONE colour only. Remounted by the parent (key) when the colour changes. */
export default function Gallery({ images, name }) {
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(null);
  const [full, setFull] = useState(false);
  const count = images.length;
  const go = (d) => setIndex((i) => (i + d + count) % count);
  const image = images[index] || {};

  useEffect(() => {
    if (!full) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setFull(false);
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === 'ArrowRight') go(1);
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [full, count]); // eslint-disable-line react-hooks/exhaustive-deps

  const arrows = count > 1 && (
    <>
      <button type="button" onClick={() => go(-1)} aria-label="Previous image" className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2"><ChevronLeft size={18} /></button>
      <button type="button" onClick={() => go(1)} aria-label="Next image" className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-2"><ChevronRight size={18} /></button>
    </>
  );
  return (
    <div className="flex min-w-0 flex-col gap-3 md:flex-row-reverse">
      <div className="relative min-w-0 flex-1">
        <motion.div className="mx-auto aspect-[4/5] max-h-[42svh] w-full cursor-zoom-in touch-pan-y overflow-hidden bg-ivory lg:max-h-none" drag={count > 1 ? 'x' : false} dragConstraints={{ left: 0, right: 0 }} dragElastic={0.2}
          onDragEnd={(_, info) => { if (info.offset.x < -50) go(1); else if (info.offset.x > 50) go(-1); }}
          onPointerMove={(e) => { if (e.pointerType !== 'mouse' || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return; const r = e.currentTarget.getBoundingClientRect(); setZoom(`${((e.clientX - r.left) / r.width) * 100}% ${((e.clientY - r.top) / r.height) * 100}%`); }}
          onPointerLeave={() => setZoom(null)} onClick={() => setFull(true)}>
          <Img key={image.url} src={image.url} alt={image.alt || name} eager draggable={false} className="h-full w-full select-none object-contain transition-transform duration-150" style={zoom ? { transform: 'scale(2)', transformOrigin: zoom } : undefined} />
        </motion.div>
        {arrows}
        <button type="button" onClick={() => setFull(true)} aria-label="View full screen" className="absolute bottom-2 right-2 rounded-full bg-white/90 p-2"><Maximize2 size={16} /></button>
      </div>
      <div className="flex gap-2 overflow-x-auto md:w-20 md:shrink-0 md:flex-col md:overflow-visible">
        {images.map((img, i) => (
          <button key={img._id} type="button" onClick={() => setIndex(i)} aria-label={`Show ${img.type} image`} aria-current={i === index}
            className={cx('aspect-[4/5] w-11 shrink-0 lg:w-16 border md:w-full', i === index ? 'border-ink' : 'border-transparent')}>
            <Img src={img.url} alt="" className="h-full w-full object-contain" />
          </button>
        ))}
      </div>
      {full && createPortal(
        <div role="dialog" aria-modal="true" aria-label={`${name} full screen`} className="fixed inset-0 z-[80] flex items-center justify-center bg-black/95 p-4">
          <Img src={image.url} alt={image.alt || name} className="max-h-full max-w-full object-contain" />
          {arrows}
          <button type="button" autoFocus onClick={() => setFull(false)} aria-label="Close full screen" className="absolute right-4 top-4 rounded-full bg-white p-2"><X size={20} /></button>
        </div>, document.body)}
    </div>
  );
}
