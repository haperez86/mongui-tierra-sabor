let locks = 0;

/**
 * Reference-counted body scroll lock: the drawer and every dialog call `lockScroll()` while open and the
 * returned function to release it. The body is only unlocked when the last holder releases.
 */
export function lockScroll(doc: Document = document): () => void {
  locks++;
  doc.body.classList.add('scroll-locked');
  let released = false;
  return () => {
    if (released) {
      return;
    }
    released = true;
    locks = Math.max(0, locks - 1);
    if (locks === 0) {
      doc.body.classList.remove('scroll-locked');
    }
  };
}
