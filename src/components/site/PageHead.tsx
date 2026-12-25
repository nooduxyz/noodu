import { STATUS_LINE } from "@/lib/copy";

export function StatusBar() {
  return <p className="nd-testbar" data-testid="status-line"><span className="nd-dot" aria-hidden="true" />{STATUS_LINE}</p>;
}

export function PageHead({ title, lede, status = false }: { title: string; lede?: React.ReactNode; status?: boolean }) {
  return (
    <div className="nd-pagehead" data-reveal>
      {status ? <StatusBar /> : null}
      <h1 className="nd-h1">{title}</h1>
      {lede ? <p>{lede}</p> : null}
    </div>
  );
}
