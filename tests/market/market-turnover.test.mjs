import test from "node:test";
import assert from "node:assert/strict";

const bundle = await import(process.env.MARKET_BUNDLE);
const {
  combineTrendSeries,
  computeTurnoverSnapshot,
  parseTurnoverQuotes,
  parseTurnoverTrends,
  shanghaiNow,
  startOfWeek,
} = bundle;

/** Build a Tencent index quote line with a total-turnover field at [37]. */
function quoteLine(code, fields = {}) {
  const cells = Array.from({ length: 80 }, () => "0");
  cells[1] = fields.name ?? "指数";
  cells[3] = "1";
  cells[30] = fields.time ?? "20261202151800";
  cells[37] = String(fields.amountWan ?? 0);
  return `v_${code}="${cells.join("~")}";`;
}

/** One cumulative minute point, in 亿元. */
function point(date, time, amountYi) {
  return { date, time, amountYi };
}

/** Tencent `day/query` shape for one index. */
function dayPayload(code, days) {
  return {
    data: {
      [code]: {
        data: days.map((day) => ({
          date: day.date,
          data: day.bars,
        })),
      },
    },
  };
}

// 沪市 cumulative intraday amounts (亿元)
const FULL_SH = [
  point("2026-11-27", "09:30", 10),
  point("2026-11-27", "15:00", 20),
  point("2026-12-01", "09:30", 60),
  point("2026-12-01", "10:30", 100),
  point("2026-12-01", "15:00", 120),
  point("2026-12-02", "09:30", 80),
  point("2026-12-02", "10:30", 140),
  point("2026-12-02", "15:00", 190),
];

// 深市 cumulative intraday amounts (亿元)
const FULL_SZ = [
  point("2026-11-27", "09:30", 5),
  point("2026-11-27", "15:00", 10),
  point("2026-12-01", "09:30", 40),
  point("2026-12-01", "10:30", 70),
  point("2026-12-01", "15:00", 80),
  point("2026-12-02", "09:30", 40),
  point("2026-12-02", "10:30", 70),
  point("2026-12-02", "15:00", 90),
];

/** Drop the still-future 15:00 rows when simulating a 10:30 refresh. */
function intradayUntil(series, date, time) {
  return series.filter(
    (p) => p.date < date || (p.date === date && p.time <= time),
  );
}

test("parseTurnoverQuotes sums Shanghai + Shenzhen and reads HSTECH", () => {
  const text = [
    quoteLine("sh000001", { amountWan: 83543735 }),
    quoteLine("sz399001", { amountWan: 98283823 }),
    quoteLine("hkHSTECH", {
      amountWan: 4473920.3801,
      time: "2026/12/02 15:19:24",
    }),
  ].join("\n");

  const quote = parseTurnoverQuotes(text);

  assert.equal(quote.aShareYi, 18182.76);
  assert.equal(quote.hsTechYi, 447.39);
  assert.equal(quote.tradeDate, "2026-12-02");
});

test("parseTurnoverQuotes never publishes half of the two-market total", () => {
  const onlyShanghai = parseTurnoverQuotes(
    quoteLine("sh000001", { amountWan: 83543735 }),
  );
  assert.equal(onlyShanghai, null);

  const withHsTech = parseTurnoverQuotes(
    [
      quoteLine("sh000001", { amountWan: 83543735 }),
      quoteLine("hkHSTECH", { amountWan: 4473920.38 }),
    ].join("\n"),
  );
  assert.equal(withHsTech.aShareYi, undefined);
  assert.equal(withHsTech.hsTechYi, 447.39);
});

test("parseTurnoverQuotes skips zero/placeholder turnover", () => {
  assert.equal(parseTurnoverQuotes(quoteLine("sh000001")), null);
  assert.equal(
    parseTurnoverQuotes(
      `${quoteLine("sh000001", { amountWan: 0 })}\n${quoteLine(
        "sz399001",
        { amountWan: 0 },
      )}`,
    ),
    null,
  );
});

test("parseTurnoverTrends reads cumulative 元 amounts as 亿元", () => {
  const payload = dayPayload("sh000001", [
    {
      date: "20261202",
      bars: [
        "0930 3600.00 4568739 7024152763.40",
        "0931 3657.66 21197449 34327218299.00",
      ],
    },
    {
      date: "20261201",
      bars: ["0930 3644.20 100 8872962630.00"],
    },
  ]);

  const points = parseTurnoverTrends(payload, "sh000001");

  assert.deepEqual(points, [
    { date: "2026-12-01", time: "09:30", amountYi: 88.7296263 },
    { date: "2026-12-02", time: "09:30", amountYi: 70.241527634 },
    { date: "2026-12-02", time: "09:31", amountYi: 343.27218299 },
  ]);
});

test("parseTurnoverTrends drops malformed bars and missing days", () => {
  const payload = dayPayload("sh000001", [
    {
      date: "20261202",
      bars: [
        "not-a-bar",
        "930 3600 100 100000000",
        "0931 3600 100 -10",
        "0932 3600 100 100000000",
      ],
    },
  ]);

  assert.deepEqual(parseTurnoverTrends(payload, "sh000001"), [
    { date: "2026-12-02", time: "09:32", amountYi: 1 },
  ]);
  assert.deepEqual(parseTurnoverTrends({ data: null }, "sh000001"), []);
});

test("combineTrendSeries sums cumulative amounts and carries a missing side", () => {
  const combined = combineTrendSeries(
    [point("2026-12-02", "09:30", 1), point("2026-12-02", "09:31", 2)],
    [point("2026-12-02", "09:30", 3)],
  );

  assert.deepEqual(combined, [
    { date: "2026-12-02", time: "09:30", amountYi: 4 },
    // 深市 09:31 is missing; its 09:30 amount is carried forward.
    { date: "2026-12-02", time: "09:31", amountYi: 5 },
  ]);
});

test("startOfWeek returns the Monday of the Beijing calendar week", () => {
  assert.equal(startOfWeek("2026-11-30"), "2026-11-30");
  assert.equal(startOfWeek("2026-12-02"), "2026-11-30");
  assert.equal(startOfWeek("2026-12-06"), "2026-11-30");
  assert.equal(startOfWeek("2026-12-07"), "2026-12-07");
});

test("shanghaiNow uses Beijing time, not the host timezone", () => {
  const { date, time } = shanghaiNow(new Date("2026-12-02T02:30:00.000Z"));
  assert.equal(date, "2026-12-02");
  assert.equal(time, "10:30");
});

test("intraday snapshot compares against the previous day at the same time", () => {
  const snapshot = computeTurnoverSnapshot({
    quote: { aShareYi: 210, hsTechYi: 447.39, tradeDate: "2026-12-02" },
    shTrends: intradayUntil(FULL_SH, "2026-12-02", "10:30"),
    szTrends: intradayUntil(FULL_SZ, "2026-12-02", "10:30"),
    today: "2026-12-02",
    now: new Date("2026-12-02T02:30:00.000Z"),
  });

  assert.equal(snapshot.tradeDate, "2026-12-02");
  assert.equal(snapshot.aShareYi, 210);
  assert.equal(snapshot.prevAShareYi, 170);
  assert.equal(snapshot.aShareChangePct, 23.53);
  assert.equal(snapshot.compareBasis, "same-time");
  assert.equal(snapshot.live, true);
  assert.equal(snapshot.hsTechYi, 447.39);
  assert.deepEqual(
    snapshot.week.map((d) => [d.date, d.aShareYi]),
    [
      ["2026-12-01", 200],
      ["2026-12-02", 210],
    ],
  );
});

test("after the close the snapshot compares full-day totals", () => {
  const snapshot = computeTurnoverSnapshot({
    quote: { aShareYi: 280, tradeDate: "2026-12-02" },
    shTrends: FULL_SH,
    szTrends: FULL_SZ,
    today: "2026-12-02",
    now: new Date("2026-12-02T08:00:00.000Z"), // 16:00 Beijing
  });

  assert.equal(snapshot.aShareYi, 280);
  assert.equal(snapshot.prevAShareYi, 200);
  assert.equal(snapshot.aShareChangePct, 40);
  assert.equal(snapshot.compareBasis, "full-day");
  assert.equal(snapshot.live, false);
});

test("weekend snapshot shows the completed session and stays closed", () => {
  const sh = [
    point("2026-12-02", "09:30", 10),
    point("2026-12-03", "09:30", 20),
    point("2026-12-04", "09:30", 30),
  ];
  const sz = [
    point("2026-12-02", "09:30", 10),
    point("2026-12-03", "09:30", 20),
    point("2026-12-04", "09:30", 30),
  ];

  const snapshot = computeTurnoverSnapshot({
    quote: { aShareYi: 60, tradeDate: "2026-12-04" },
    shTrends: sh,
    szTrends: sz,
    today: "2026-12-05", // Saturday
    now: new Date("2026-12-05T04:00:00.000Z"),
  });

  assert.equal(snapshot.tradeDate, "2026-12-04");
  assert.equal(snapshot.aShareYi, 60);
  assert.equal(snapshot.prevAShareYi, 40);
  assert.equal(snapshot.aShareChangePct, 50);
  assert.equal(snapshot.compareBasis, "full-day");
  assert.equal(snapshot.live, false);
  assert.deepEqual(
    snapshot.week.map((d) => [d.date, d.aShareYi]),
    [
      ["2026-12-02", 20],
      ["2026-12-03", 40],
      ["2026-12-04", 60],
    ],
  );
});

test("Monday pre-open has no bars for the new week", () => {
  const sh = [
    point("2026-12-03", "09:30", 20),
    point("2026-12-04", "09:30", 30),
  ];
  const sz = [
    point("2026-12-03", "09:30", 20),
    point("2026-12-04", "09:30", 30),
  ];

  const snapshot = computeTurnoverSnapshot({
    quote: { aShareYi: 60, tradeDate: "2026-12-04" },
    shTrends: sh,
    szTrends: sz,
    today: "2026-12-07", // Monday
    now: new Date("2026-12-07T00:00:00.000Z"), // 08:00 Beijing
  });

  assert.equal(snapshot.tradeDate, "2026-12-04");
  assert.deepEqual(snapshot.week, []);
  assert.equal(snapshot.live, false);
});

test("weekly bars exclude the previous week", () => {
  const snapshot = computeTurnoverSnapshot({
    quote: { aShareYi: 280, tradeDate: "2026-12-02" },
    shTrends: FULL_SH,
    szTrends: FULL_SZ,
    today: "2026-12-02",
    now: new Date("2026-12-02T08:00:00.000Z"),
  });

  assert.deepEqual(
    snapshot.week.map((d) => d.date),
    ["2026-12-01", "2026-12-02"],
  );
});

test("without history only current values survive", () => {
  const snapshot = computeTurnoverSnapshot({
    quote: { aShareYi: 100, tradeDate: "2026-12-02" },
    shTrends: [],
    szTrends: [],
    today: "2026-12-02",
    now: new Date("2026-12-02T02:30:00.000Z"),
  });

  assert.equal(snapshot.aShareYi, 100);
  assert.equal(snapshot.prevAShareYi, undefined);
  assert.equal(snapshot.aShareChangePct, undefined);
  assert.equal(snapshot.compareBasis, "full-day");
  assert.deepEqual(snapshot.week, []);
});

test("a single history series is discarded rather than understating the total", () => {
  const snapshot = computeTurnoverSnapshot({
    quote: { aShareYi: 100, tradeDate: "2026-12-02" },
    shTrends: FULL_SH,
    szTrends: [],
    today: "2026-12-02",
    now: new Date("2026-12-02T02:30:00.000Z"),
  });

  assert.equal(snapshot.aShareYi, 100);
  assert.equal(snapshot.aShareChangePct, undefined);
  assert.deepEqual(snapshot.week, []);
});

test("trend history can supply the current value when the quote is missing", () => {
  const snapshot = computeTurnoverSnapshot({
    quote: null,
    shTrends: intradayUntil(FULL_SH, "2026-12-02", "10:30"),
    szTrends: intradayUntil(FULL_SZ, "2026-12-02", "10:30"),
    today: "2026-12-02",
    now: new Date("2026-12-02T02:30:00.000Z"),
  });

  assert.equal(snapshot.aShareYi, 210);
  assert.equal(snapshot.prevAShareYi, 170);
  assert.equal(snapshot.aShareChangePct, 23.53);
  assert.equal(snapshot.hsTechYi, undefined);
  assert.equal(snapshot.live, true);
});

test("a quote newer than the history appends today's bar", () => {
  const sh = [
    point("2026-12-01", "09:30", 60),
    point("2026-12-01", "15:00", 120),
  ];
  const sz = [
    point("2026-12-01", "09:30", 40),
    point("2026-12-01", "15:00", 80),
  ];

  const snapshot = computeTurnoverSnapshot({
    quote: { aShareYi: 210, tradeDate: "2026-12-02" },
    shTrends: sh,
    szTrends: sz,
    today: "2026-12-02",
    now: new Date("2026-12-02T02:30:00.000Z"),
  });

  assert.equal(snapshot.tradeDate, "2026-12-02");
  assert.equal(snapshot.aShareYi, 210);
  assert.equal(snapshot.prevAShareYi, 200);
  assert.equal(snapshot.aShareChangePct, 5);
  assert.deepEqual(
    snapshot.week.map((d) => [d.date, d.aShareYi]),
    [
      ["2026-12-01", 200],
      ["2026-12-02", 210],
    ],
  );
});

test("no current A-share value yields no snapshot", () => {
  assert.equal(
    computeTurnoverSnapshot({
      quote: null,
      shTrends: [],
      szTrends: [],
      today: "2026-12-02",
      now: new Date("2026-12-02T02:30:00.000Z"),
    }),
    null,
  );
});
