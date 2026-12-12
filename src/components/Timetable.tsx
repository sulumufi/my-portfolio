import { EDUCATION, JOBS, LINES, profile, skills, stationById } from "@/lib/career";
import ShowOnMap from "./ShowOnMap";

// Plain, readable version of every stop: for recruiters, screen readers and search engines.
export default function Timetable() {
  return (
    <section id="timetable" className="timetable">
      <div className="tt-head">
        <div className="eyebrow">TIMETABLE</div>
        <h2>Every stop on the network</h2>
        <p>{profile.summary}</p>
      </div>

      {JOBS.map((job) => {
        const L = LINES[job.line];
        return (
          <article key={job.id} className="tt-job" style={{ ["--line" as string]: L.color }}>
            <header>
              <div>
                <h3>{job.company}</h3>
                <div className="tt-role">{job.role}</div>
              </div>
              <div className="tt-meta">
                <span>{job.dates}</span>
                <span>{job.location}</span>
              </div>
            </header>
            <ol>
              {job.stations.map((id) => {
                const s = stationById[id];
                return (
                  <li key={id}>
                    <span className="tt-dot" />
                    <div className="tt-main">
                      <div className="tt-name">
                        {s.name}
                        <span className="tt-big" style={{ color: L.color }}>{s.big}</span>
                        <span className="tt-ml">{s.ml}</span>
                      </div>
                      <p>{s.full}</p>
                      <div className="tt-stack">
                        {s.stack?.map((t) => <span key={t} className="chip">{t}</span>)}
                        <ShowOnMap id={id} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          </article>
        );
      })}

      <div className="tt-grid">
        <article className="tt-job" style={{ ["--line" as string]: LINES.campus.color }}>
          <header><div><h3>Education</h3><div className="tt-role">Campus Line</div></div></header>
          <ol>
            {EDUCATION.map((e) => (
              <li key={e.school}>
                <span className="tt-dot" />
                <div className="tt-main">
                  <div className="tt-name">{e.degree}</div>
                  <p>{e.school} · {e.score} · {e.dates}</p>
                </div>
              </li>
            ))}
          </ol>
        </article>
        <article className="tt-job tt-skills" style={{ ["--line" as string]: "#1B1B1F" }}>
          <header><div><h3>Skills</h3><div className="tt-role">Rolling stock</div></div></header>
          {skills.map((g) => (
            <div key={g.group} className="tt-skill">
              <b>{g.group}</b>
              <div>{g.items.map((i) => <span key={i} className="chip">{i}</span>)}</div>
            </div>
          ))}
        </article>
      </div>
    </section>
  );
}
