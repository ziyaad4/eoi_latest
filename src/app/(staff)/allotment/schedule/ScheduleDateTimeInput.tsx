"use client";

import { useEffect, useState } from "react";

type ScheduleDateTimeInputProps = {
  name: string;
  label: string;
  style?: React.CSSProperties;
};

function toLocalDateTimeMin(date = new Date()) {
  const nextMinute = new Date(date.getTime() + 60_000);
  nextMinute.setSeconds(0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${nextMinute.getFullYear()}-${pad(nextMinute.getMonth() + 1)}-${pad(nextMinute.getDate())}T${pad(nextMinute.getHours())}:${pad(nextMinute.getMinutes())}`;
}

export default function ScheduleDateTimeInput({ name, label, style }: ScheduleDateTimeInputProps) {
  const [minValue, setMinValue] = useState(() => toLocalDateTimeMin());
  const [value, setValue] = useState("");
  const [warning, setWarning] = useState("");

  useEffect(() => {
    const syncMin = () => setMinValue(toLocalDateTimeMin());
    syncMin();
    const timer = window.setInterval(syncMin, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  function handleChange(next: string) {
    const currentMin = toLocalDateTimeMin();
    setMinValue(currentMin);
    if (next && next < currentMin) {
      setValue(currentMin);
      setWarning("Past date or time is not allowed. Adjusted to the next available time.");
      return;
    }
    setValue(next);
    setWarning("");
  }

  return (
    <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
      {label}
      <input
        name={name}
        type="datetime-local"
        min={minValue}
        value={value}
        onChange={(event) => handleChange(event.target.value)}
        required
        style={style}
      />
      {warning && (
        <small role="status" style={{ color: "var(--status-bad-fg, #b91c1c)", fontSize: 11 }}>
          {warning}
        </small>
      )}
    </label>
  );
}
