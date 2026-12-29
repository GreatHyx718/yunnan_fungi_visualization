import { useEffect, useRef } from "react";
import Cover from "./components/layout/Cover.jsx";
import Footer from "./components/layout/Footer.jsx";
import storyboard1 from "./images/storyboard1.jpg";
import storyboard2 from "./images/storyboard2.jpg";
import storyboard3 from "./images/storyboard3.jpg";
import storyboard4 from "./images/storyboard4.jpg";
import storyboard5 from "./images/storyboard5.jpg";
import storyboard6 from "./images/storyboard6.jpg";
import storyboard7 from "./images/storyboard7.jpg";
import storyboard8 from "./images/storyboard8.jpg";
import Sunburst from "./components/sections/HierarchyNetwork.jsx";
import BubbleMap from "./components/sections/BubbleMap.jsx";
import MonthBars from "./components/sections/MonthBars.jsx";
import Treemaps from "./components/sections/Treemaps.jsx";
import FamilyCards from "./components/sections/FamilyCards.jsx";
import Hotspots from "./components/sections/Hotspots.jsx";
import Amanita from "./components/sections/Amanita.jsx";
import Poison from "./components/sections/Poison.jsx";

// Blur band over the cover/storyboard seam: no blur at the top of the page, full blur after
// the reader has scrolled about a third of a screen.
function SeamBlur() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    const update = () => {
      const t = Math.min(1, Math.max(0, window.scrollY / (window.innerHeight * 0.35)));
      const v = t === 0 ? "none" : `blur(${(t * 20).toFixed(1)}px)`;
      el.style.backdropFilter = v;
      el.style.webkitBackdropFilter = v;
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return <div ref={ref} className="seam-blur" aria-hidden="true" />;
}

// Text and chart line up in every story section:
// 1. The chart starts at the height of the section heading. The heading's distance from the top
//    of the text column is measured here and stored as --head-offset on the section; the stage
//    uses it as its top padding. Text column and stage start at the same y (grid row), so the two
//    tops match before, during and after the sticky part.
// 2. When the sticky chart is released and scrolls away with the page, the text of the last block
//    should sit at that same height. The block keeps its own height (so its vertical rule is
//    unchanged); only the space below it is set. At release the stage bottom meets the column
//    bottom, so the stage top is (column bottom - stage height).
function alignStorySections() {
  const narrow = window.innerWidth <= 900;
  document.querySelectorAll(".story-section").forEach((section) => {
    const col = section.querySelector(".story-col");
    const stage = section.querySelector(".story-stage");
    const heading = col?.querySelector("h2");
    if (!col || !stage || !heading) return;
    const offset = Math.max(0, heading.getBoundingClientRect().top - col.getBoundingClientRect().top);
    section.style.setProperty("--head-offset", `${offset.toFixed(1)}px`);

    if (!col.classList.contains("story-col--blocks")) return;
    const last = col.querySelector(".story-block:last-child");
    const lastText = last?.firstElementChild;
    if (!last || !lastText) return;
    if (narrow) {
      last.style.marginBottom = "";
      return;
    }
    const margin = parseFloat(getComputedStyle(last).marginBottom) || 0;
    const releasedStageTop = col.getBoundingClientRect().bottom - stage.offsetHeight;
    const delta = lastText.getBoundingClientRect().top - releasedStageTop - offset;
    last.style.marginBottom = `${Math.max(0, margin + delta).toFixed(1)}px`;
  });
}

function useAlignStorySections() {
  useEffect(() => {
    let raf = 0;
    const run = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(alignStorySections);
    };
    run();
    const ro = new ResizeObserver(run);
    document.querySelectorAll(".story-col, .story-stage").forEach((el) => ro.observe(el));
    window.addEventListener("resize", run);
    window.addEventListener("load", run);
    document.fonts?.ready.then(run);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", run);
      window.removeEventListener("load", run);
    };
  }, []);
}

const Storyboard = ({ src, n }) => (
  <img className="storyboard" src={src} alt={`Storyboard ${n}`} style={{ display: "block", width: "100%", height: "auto" }} />
);

export default function App() {
  useAlignStorySections();
  return (
    <>
      <Cover />
      <SeamBlur />
      <Storyboard src={storyboard1} n={1} />
      <div className="seam-blur seam-blur--static" aria-hidden="true" />
      <main>
        <Sunburst />
        <Storyboard src={storyboard2} n={2} />
        <BubbleMap />
        <Storyboard src={storyboard3} n={3} />
        <MonthBars />
        <Storyboard src={storyboard4} n={4} />
        <Treemaps />
        <Storyboard src={storyboard5} n={5} />
        <FamilyCards />
        <Storyboard src={storyboard6} n={6} />
        <Hotspots />
        <Storyboard src={storyboard7} n={7} />
        <Amanita />
        <Storyboard src={storyboard8} n={8} />
        <Poison />
        <div className="seam-blur seam-blur--static" aria-hidden="true" />
      </main>
      <Footer />
    </>
  );
}
