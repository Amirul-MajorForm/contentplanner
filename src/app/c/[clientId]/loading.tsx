export default function Loading() {
  return (
    <>
      <header className="header">
        <div className="header-row">
          <div className="skeleton" style={{ width: 44, height: 44 }} />
          <div style={{ flex: 1 }}>
            <div className="skeleton" style={{ width: 140, height: 20 }} />
            <div className="skeleton" style={{ width: 180, height: 13, marginTop: 6 }} />
          </div>
        </div>
        <div className="skeleton header-second" style={{ height: 40, borderRadius: 9 }} />
      </header>
      <div className="content content-narrow" aria-busy="true">
        <p className="note" style={{ margin: 0 }}>Loading ideas…</p>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card" style={{ padding: 14, borderRadius: 12 }}>
            <div style={{ display: "flex", gap: 8 }}>
              <div className="skeleton" style={{ width: 52, height: 20, borderRadius: 999 }} />
              <div className="skeleton" style={{ width: 90, height: 20 }} />
            </div>
            <div className="skeleton" style={{ width: "80%", height: 16, marginTop: 10 }} />
            <div className="skeleton" style={{ width: "50%", height: 13, marginTop: 8 }} />
          </div>
        ))}
      </div>
    </>
  );
}
