import Link from "next/link";
import { profile } from "@/lib/career";

export default function Footer() {
  return (
    <footer id="contact" className="footer">
      <div className="footer-inner">
        <div className="eyebrow light">LAST STOP ON THIS PAGE</div>
        <h2>Next station: your team.</h2>
        <p>Building something with distributed systems, data pipelines or workflow orchestration? Let&apos;s talk.</p>
        <div className="footer-actions">
          <a className="btn-light" href={`mailto:${profile.email}`}>{profile.email}</a>
          <a className="btn-ghost" href={profile.linkedin} target="_blank" rel="noreferrer">LinkedIn ↗</a>
          <a className="btn-ghost" href={profile.github} target="_blank" rel="noreferrer">GitHub ↗</a>
          <Link className="btn-ghost" href="/resume">Resume</Link>
        </div>
        <div className="footer-dots" aria-hidden>
          <i style={{ background: "#1FA463" }} />
          <i style={{ background: "#2F6FED" }} />
          <i style={{ background: "#8B5CF6" }} />
          <i style={{ background: "#F28C28" }} />
        </div>
      </div>
    </footer>
  );
}
