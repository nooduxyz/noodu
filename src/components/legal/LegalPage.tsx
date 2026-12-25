import Link from "next/link";

export type Clause = { id: string; title: string; clauses: React.ReactNode[] };

/** Numbered text page with a list of its sections at the side. */
export function LegalPage({ title, date, intro, sections }: { title: string; date: string; intro: React.ReactNode[]; sections: Clause[] }) {
  return (
    <div className="nd-page nd-container nd-legal">
      <div className="nd-legalhead">
        <h1>{title}</h1>
        <p>Text of<br />{date}</p>
      </div>
      <div className="nd-legalgrid">
        <article>
          {intro.map((p, i) => <p key={i}>{p}</p>)}
          {sections.map((s, i) => (
            <section key={s.id} id={s.id}>
              <h2>{i + 1}. {s.title}</h2>
              {s.clauses.map((c, k) => <div className="nd-clause" key={k}><span>{i + 1}.{k + 1}</span><div>{c}</div></div>)}
            </section>
          ))}
        </article>
        <nav className="nd-toc" aria-label="Sections">
          <div>
            <p>Sections</p>
            {sections.map((s, i) => <Link key={s.id} href={`#${s.id}`}>{i + 1}. {s.title}</Link>)}
          </div>
        </nav>
      </div>
    </div>
  );
}
