import { useEffect, useState } from "react";

/**
 * True while the element's top is above `line` (share of the screen height from the top), i.e.
 * once the reader has scrolled it up into the reading area. Turns false again when scrolling back
 * up, so marks and chart notes can be drawn and taken back with the scroll.
 */
export default function useInView(ref, line = 0.75) {
  const [inView, setInView] = useState(false);
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = ref.current;
      if (el) setInView(el.getBoundingClientRect().top < window.innerHeight * line);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [ref, line]);
  return inView;
}
