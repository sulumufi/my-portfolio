import Link from "next/link";
import type { Metadata } from "next";
import { EDUCATION, JOBS, profile, skills, stationById } from "@/lib/career";
import PrintButton from "./PrintButton";

export const metadata: Metadata = {
  title: `Resume · ${profile.name}`,
  description: `${profile.name}, ${profile.title}. ${profile.summary}`,
};

// The classic, skimmable version. Prints cleanly to PDF.
export default function ResumePage() {
  return (
    <main className="resume">
      <div className="resume-bar no-print">
        <Link href="/">← Back to the map</Link>
        <PrintButton />
      </div>
      <header>
        <h1>{profile.name}</h1>
        <p>
          {profile.title} · {profile.location} ·{" "}
          <a href={`mailto:${profile.email}`}>{profile.email}</a> ·{" "}
          <a href={profile.linkedin}>LinkedIn</a> · <a href={profile.github}>GitHub</a>
        </p>
      </header>

      <section>
        <h2>Summary</h2>
        <p>{profile.summary}</p>
      </section>

      <section>
        <h2>Technical Skills</h2>
        <ul className="resume-skills">
          {skills.map((g) => (
            <li key={g.group}>
              <b>{g.group}:</b> {g.items.join(", ")}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2>Professional Experience</h2>
        {JOBS.map((j) => (
          <div key={j.id} className="resume-job">
            <div className="resume-row">
              <b>{j.company}</b>
              <span>{j.location}</span>
            </div>
            <div className="resume-row">
              <i>{j.role}</i>
              <i>{j.dates}</i>
            </div>
            <ul>
              {j.stations.map((id) => (
                <li key={id}>{stationById[id].full}</li>
              ))}
            </ul>
          </div>
        ))}
      </section>

      <section>
        <h2>Education</h2>
        {EDUCATION.map((e) => (
          <div key={e.school} className="resume-job">
            <div className="resume-row">
              <b>{e.school}</b>
              <span>{e.location}</span>
            </div>
            <div className="resume-row">
              <i>
                {e.degree} · {e.score}
              </i>
              <i>{e.dates}</i>
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}
