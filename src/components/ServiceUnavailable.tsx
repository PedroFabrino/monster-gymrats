import { SERVICE_NOT_CONFIGURED_MESSAGE } from "@/domain/preview-fallback";

/** Full-screen fail-closed notice shown when production runs without backend configuration. */
export function ServiceUnavailable() {
  return (
    <main
      role="alert"
      style={{
        minHeight: "100dvh",
        display: "grid",
        placeItems: "center",
        padding: "24px",
        background: "#0a0b0e",
        color: "#f2f4f7",
        textAlign: "center",
      }}
    >
      <div>
        <h1 style={{ fontSize: "1.25rem", marginBottom: "8px", color: "#95d600" }}>
          Service unavailable
        </h1>
        <p style={{ opacity: 0.8 }}>{SERVICE_NOT_CONFIGURED_MESSAGE}</p>
      </div>
    </main>
  );
}
