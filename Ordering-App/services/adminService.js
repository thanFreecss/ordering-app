function manilaDateParts(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(date);
  return Object.fromEntries(parts.filter(part => part.type !== "literal").map(part => [part.type, Number(part.value)]));
}

function getManilaRange(period, now = new Date()) {
  const { year, month, day } = manilaDateParts(now);
  let startDay = day;
  if (period === "week") {
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    startDay -= (weekday + 6) % 7;
  } else if (period === "month") {
    startDay = 1;
  } else if (period !== "day") {
    throw new TypeError("Sales period must be day, week, or month.");
  }
  const start = new Date(Date.UTC(year, month - 1, startDay) - 8 * 60 * 60 * 1000);
  return { start, end: now };
}

function salesSeries(period, rows, start) {
  if (period === "day") {
    const values = Array.from({ length: 6 }, (_value, index) => ({
      label: `${String(index * 4).padStart(2, "0")}:00`,
      revenue: 0
    }));
    for (const row of rows) {
      if (row.bucket >= 0 && row.bucket < values.length) values[row.bucket].revenue = Number(row.revenue);
    }
    return values;
  }

  if (period === "week") {
    const totals = new Map(rows.map(row => [String(row.bucket), Number(row.revenue)]));
    return Array.from({ length: 7 }, (_value, index) => {
      const date = new Date(start.getTime() + index * 24 * 60 * 60 * 1000);
      const key = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(date);
      const label = new Intl.DateTimeFormat("en-PH", { timeZone: "Asia/Manila", weekday: "short" }).format(date);
      return { label, revenue: totals.get(key) || 0 };
    });
  }

  const totals = new Map(rows.map(row => [Number(row.bucket), Number(row.revenue)]));
  return Array.from({ length: 6 }, (_value, index) => {
    const first = index * 5 + 1;
    const last = index === 5 ? 31 : first + 4;
    return { label: `${first}-${last}`, revenue: totals.get(index) || 0 };
  });
}

module.exports = { getManilaRange, manilaDateParts, salesSeries };
