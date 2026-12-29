/**
 * A row of round controls that never grows beyond its place: when they do not all fit it turns sideways, and the ones
 * about to leave get smaller and smaller while the next ones grow on the other side. While they fit, it is just a row.
 */

/** Pixels: where they start to shrink, seen from each end. And the smallest they get. */
const ZONE = 66;
const LEAST = 0.2;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/**
 * Makes a wheel of an element. Returns what to call after changing what it holds. In a page that scrolls (`inPage`)
 * the mouse wheel keeps moving the page.
 */
export function wheelOf(el: HTMLElement, { zone = ZONE, least = LEAST, inPage = false } = {}): () => void {
  el.classList.add('wheel');
  const turn = () => {
    const width = el.clientWidth;
    const max = el.scrollWidth - width;
    const at = el.scrollLeft;
    const items = [...el.children] as HTMLElement[];
    // Only towards the ends that still hide something.
    const [before, after] = max > 1 ? [clamp(at / 48, 0, 1), clamp((max - at) / 48, 0, 1)] : [0, 0];
    const sizes = items.map((item) => {
      const x = item.offsetLeft + item.offsetWidth / 2 - at;
      const near = (d: number, hides: number) => 1 - (1 - clamp(d / zone, least, 1)) * hides;
      return Math.min(near(x, before), near(width - x, after));
    });
    items.forEach((item, i) => (item.style.transform = sizes[i]! < 1 ? `scale(${sizes[i]!.toFixed(3)})` : ''));
  };
  el.addEventListener('scroll', turn, { passive: true });
  if (!inPage) el.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      el.scrollLeft += Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY;
    },
    { passive: false },
  );
  new ResizeObserver(turn).observe(el);
  return turn;
}
