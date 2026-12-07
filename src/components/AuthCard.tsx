export function AuthCard({ title, sub, children }: { title: string; sub?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="login">
      <div className="card login-card">
        <div className="logo" style={{ padding: 0 }}>
          <div className="logo-mark" />
          <span style={{ fontFamily: "var(--font-display)", fontWeight: 700, fontSize: 15 }}>ContentLab</span>
        </div>
        <div>
          <h1>{title}</h1>
          {sub && <p className="secondary" style={{ margin: "4px 0 0" }}>{sub}</p>}
        </div>
        {children}
      </div>
    </main>
  );
}
