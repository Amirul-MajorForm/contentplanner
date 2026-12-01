export default function Loading() {
  return (
    <>
      <header className="header">
        <div className="header-row">
          <div className="skeleton" style={{ width: 44, height: 44 }} />
          <div style={{ flex: 1 }}>
            <div className="skeleton" style={{ width: "70%", height: 20 }} />
            <div className="skeleton" style={{ width: "50%", height: 14, marginTop: 8 }} />
          </div>
        </div>
        <div className="skeleton header-second" style={{ height: 40, borderRadius: 9 }} />
      </header>
      <div className="content content-narrow" aria-busy="true">
        <p className="note" style={{ margin: 0 }}>Loading the brief…</p>
        <div className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i}>
              <div className="skeleton" style={{ width: 90, height: 10 }} />
              <div className="skeleton" style={{ width: "85%", height: 16, marginTop: 8 }} />
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
