import tape from "../../images/tape-w1028-16.png";

/**
 * Data note (数据说明) on a taped piece of note paper: how the data limits what a chapter can say
 * (record counts, missing coordinates, sampling bias). Kept out of the main text (改版方案 2.5).
 */
export default function DataNote({ title = "About the data", tilt = -1, className = "", children }) {
  return (
    <aside className={`nb-datanote ${className}`} style={{ "--tilt": `${tilt}deg` }}>
      <img className="nb-datanote__tape" src={tape} alt="" aria-hidden="true" />
      <p className="nb-datanote__label">{title}</p>
      <div className="nb-datanote__body">{children}</div>
    </aside>
  );
}
