import { useState } from "react";

const PINE_SCRIPT = `// Waiting for strategy instructions...
// Once the strategy is provided, the full Pine Script will appear here.`;

const SCRIPT_READY = false;

export default function Home() {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!SCRIPT_READY) return;
    navigator.clipboard.writeText(PINE_SCRIPT).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div style={{ padding: "20px", fontFamily: "monospace", maxWidth: "900px", margin: "0 auto" }}>
      <h1 style={{ marginBottom: "10px" }} data-testid="text-title">Pine Script Generator</h1>
      <p style={{ marginBottom: "20px", color: "#666" }} data-testid="text-subtitle">
        The script will appear below once the strategy is built. The badge shows the current status.
      </p>
      <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "20px" }}>
        <button
          data-testid="button-copy"
          onClick={handleCopy}
          disabled={!SCRIPT_READY}
          style={{
            padding: "10px 24px",
            fontSize: "16px",
            cursor: SCRIPT_READY ? "pointer" : "not-allowed",
            backgroundColor: copied ? "#22c55e" : SCRIPT_READY ? "#2563eb" : "#6b7280",
            color: "white",
            border: "none",
            borderRadius: "4px",
            opacity: SCRIPT_READY ? 1 : 0.6,
          }}
        >
          {copied ? "Copied!" : "Copy Pine Script"}
        </button>
        <span
          data-testid="badge-status"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            padding: "4px 12px",
            fontSize: "13px",
            fontWeight: 600,
            borderRadius: "9999px",
            backgroundColor: SCRIPT_READY ? "#dcfce7" : "#fef3c7",
            color: SCRIPT_READY ? "#166534" : "#92400e",
            border: SCRIPT_READY ? "1px solid #bbf7d0" : "1px solid #fde68a",
          }}
        >
          {SCRIPT_READY ? (
            <>
              <span style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#22c55e" }} />
              Ready
            </>
          ) : (
            <>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  backgroundColor: "#f59e0b",
                  animation: "pulse 1.5s ease-in-out infinite",
                }}
              />
              Generating...
            </>
          )}
        </span>
      </div>
      <pre
        data-testid="text-script"
        style={{
          backgroundColor: "#1e1e1e",
          color: "#d4d4d4",
          padding: "16px",
          borderRadius: "4px",
          overflow: "auto",
          maxHeight: "600px",
          fontSize: "12px",
          lineHeight: "1.5",
          whiteSpace: "pre",
        }}
      >
        {PINE_SCRIPT}
      </pre>
      <style>{`
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }
      `}</style>
    </div>
  );
}
