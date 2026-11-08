"use client";

import { FormEvent, useState } from "react";

// The PIN screen. Shown by the terminal layout whenever this device has no valid cookie.

export function Gate({ configured }: { configured: boolean }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState(configured ? "" : "The terminal PIN is not set on the server yet (TERMINAL_PIN).");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!pin || busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/terminal/api/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-zt": "1" },
        body: JSON.stringify({ pin }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(data.error || "Could not unlock.");
        setPin("");
        setBusy(false);
        return;
      }
      window.location.reload();
    } catch {
      setError("Network error. Check your connection.");
      setBusy(false);
    }
  };

  return (
    <main className="zt-gate">
      <form className="zt-gate-card" onSubmit={submit}>
        <div className="zt-gate-mark" aria-hidden>
          Z
        </div>
        <div className="zt-wordmark zt-gate-word">Terminal</div>
        <p className="zt-gate-sub">Private. Enter the PIN to continue.</p>
        <label className="zt-sr" htmlFor="zt-pin">
          PIN
        </label>
        <input
          id="zt-pin"
          className="zt-input zt-gate-input"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          autoFocus
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          placeholder="••••"
          disabled={!configured}
          aria-invalid={!!error}
          aria-describedby={error ? "zt-pin-error" : undefined}
        />
        <button className={`zt-btn zt-btn-primary zt-btn-block ${busy ? "is-loading" : ""}`} disabled={!configured || !pin}>
          Unlock
        </button>
        {error && (
          <p id="zt-pin-error" className="zt-gate-error" role="alert">
            {error}
          </p>
        )}
      </form>
    </main>
  );
}
