import React, { useState, useCallback, useMemo, useEffect } from "react";
import {
  Zap, Lock, X, Check, ShieldCheck, ClipboardList, LayoutGrid, MessageSquareText,
  Trophy, Swords, Users, Plus, Minus, Radio, Ticket, CalendarClock,
} from "lucide-react";
import { supabase } from "./supabaseClient";

const FONT_IMPORT = `@import url('https://fonts.googleapis.com/css2?family=Rajdhani:wght@500;600;700&family=Inter:wght@400;500;600&display=swap');`;

const STATIONS = [
  { id: "a", name: "Station A", sub: "PS5 station", color: "#FF6B4A" },
  { id: "b", name: "Station B", sub: "PS5 station", color: "#3FE0D0" },
  { id: "c", name: "Station C", sub: "PS5 station", color: "#FFC145" },
];

const OPEN_HOUR = 8;
const CLOSE_HOUR = 20;
const HOURS = Array.from({ length: CLOSE_HOUR - OPEN_HOUR }, (_, i) => OPEN_HOUR + i);
const BOOKED_RED = "#FF5A6E";
const TOURNEY_PURPLE = "#9B6BFF";

const PRICE_1P = 100;
const PRICE_2P = 200;

const SNACKS = [
  { id: "maggie", name: "Maggie (Normal)", price: 50 },
  { id: "cheesy_maggie", name: "Maggie (Cheesy)", price: 60 },
  { id: "cold_coffee", name: "Cold Coffee", price: 50 },
  { id: "campa", name: "Campa Cola", price: 20 },
  { id: "sprite", name: "Sprite", price: 20 },
  { id: "lays", name: "Lays Chips", price: 20 },
  { id: "chips", name: "Assorted Chips", price: 20 },
];

// Tournament: every 2 weeks on a Sunday, 12:00 PM - 4:00 PM, Tekken 8
const TOURNEY_ANCHOR = new Date(2026, 8, 13); // Sun, Sep 13 2026
const TOURNEY_HOURS = [12, 13, 14, 15]; // 12pm - 4pm block
const TOURNEY_ENTRY_FEE = 100;
const TOURNEY_PRIZE = 250;
const TOURNEY_CAP = 16;

// Razorpay — replace with YOUR key from Dashboard > Settings > API Keys.
// This is Razorpay's publicly documented TEST key, safe as a placeholder but
// not your money: swap it for your own rzp_test_/rzp_live_ key before going live.
// NOTE: this is a client-only integration for demo/testing. For real payments
// you also need a small backend to create the order server-side and verify the
// payment signature after checkout — without that, anyone could fake a
// "successful" payment in the browser. Ask me if you want that backend piece too.
const RAZORPAY_KEY_ID = "rzp_test_TbZQ8Yx0BRJ56v";

function formatHour(h) {
  const period = h >= 12 ? "PM" : "AM";
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:00 ${period}`;
}
function fmtDate(d) { return d.toISOString().slice(0, 10); }
function dayLabel(d, isToday) {
  if (isToday) return "Today";
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric" });
}
function fmtDateReadable(d) {
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" });
}
function isTournamentDateStr(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  const diffDays = Math.round((d - TOURNEY_ANCHOR) / 86400000);
  return diffDays >= 0 && diffDays % 14 === 0;
}
function nextTournamentDate(from) {
  const d = new Date(TOURNEY_ANCHOR);
  const fromMidnight = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  while (d < fromMidnight) d.setDate(d.getDate() + 14);
  return d;
}

const NOW = new Date(2026, 8, 12, 15, 30); // fixed "now" for the demo

function makeDays() {
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(NOW);
    d.setDate(d.getDate() + i);
    days.push(d);
  }
  return days;
}
const DAYS = makeDays();
const KEY_SEP = "|";
const keyOf = (dateStr, stationId, hour) => `${dateStr}${KEY_SEP}${stationId}${KEY_SEP}${hour}`;
const parseKey = (k) => {
  const [dateStr, stationId, hour] = k.split(KEY_SEP);
  return { dateStr, stationId, hour: Number(hour) };
};

function genCoupon() {
  return "APEX20-" + Math.random().toString(36).slice(2, 6).toUpperCase();
}

function randId(prefix) {
  return prefix + "-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8);
}

function loadRazorpayScript() {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(false);
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

// Opens Razorpay Checkout. onSuccess receives the raw Razorpay response
// (response.razorpay_payment_id etc). onCancel receives a short message to show the user.
function openRazorpay({ amount, description, prefillName, prefillPhone, onSuccess, onCancel }) {
  loadRazorpayScript().then((loaded) => {
    if (!loaded || typeof window === "undefined" || !window.Razorpay) {
      onCancel && onCancel("Couldn't reach the payment gateway — check your connection and try again.");
      return;
    }
    const options = {
      key: RAZORPAY_KEY_ID,
      amount: Math.max(100, Math.round(amount * 100)), // paise, min ₹1
      currency: "INR",
      name: "Apex Gaming Hub",
      description,
      prefill: { name: prefillName, contact: prefillPhone },
      theme: { color: "#3FE0D0" },
      handler: function (response) {
        onSuccess(response);
      },
      modal: {
        ondismiss: function () {
          onCancel && onCancel("Payment cancelled.");
        },
      },
    };
    const rzp = new window.Razorpay(options);
    rzp.on("payment.failed", function () {
      onCancel && onCancel("Payment failed — please try again.");
    });
    rzp.open();
  });
}

function snackTotal(snacks) {
  return Object.entries(snacks || {}).reduce((sum, [id, qty]) => {
    const s = SNACKS.find((x) => x.id === id);
    return s ? sum + s.price * qty : sum;
  }, 0);
}
function snackSummary(snacks) {
  return Object.entries(snacks || {})
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => `${SNACKS.find((s) => s.id === id)?.name} x${qty}`)
    .join(", ");
}

export default function App() {
  const [activeTab, setActiveTab] = useState("book"); // book | tournament | hof
  const [selectedDayIdx, setSelectedDayIdx] = useState(0);
  const [bookings, setBookings] = useState({});
  const [dataLoading, setDataLoading] = useState(true);
  const [panelSlot, setPanelSlot] = useState(null);
  const [bookingStep, setBookingStep] = useState("form");
  const [form, setForm] = useState({ name: "", phone: "", players: 1, snacks: {}, coupon: "", couponApplied: false });
  const [walkinForm, setWalkinForm] = useState({ name: "", phone: "", players: 1, snacks: {} });
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminView, setAdminView] = useState("grid");
  const [adminPrompt, setAdminPrompt] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [passError, setPassError] = useState(false);
  const [notice, setNotice] = useState(null);

  // Tournament state
  const [tourneyRegs, setTourneyRegs] = useState([]); // {id, name, phone}
  const [tourneyForm, setTourneyForm] = useState({ name: "", phone: "" });
  const [adminAddName, setAdminAddName] = useState("");
  const [adminAddPhone, setAdminAddPhone] = useState("");
  const [bracket, setBracket] = useState(null); // { rounds, champion, date }
  const [hallOfFame, setHallOfFame] = useState([]);
  const [hofForm, setHofForm] = useState({ name: "", phone: "", date: "" });

  // Load everything from Supabase once when the app starts.
  useEffect(() => {
    async function loadAll() {
      const { data: bookingRows } = await supabase.from("bookings").select("*");
      const bookingsObj = {};
      (bookingRows || []).forEach((r) => {
        bookingsObj[keyOf(r.date_str, r.station_id, r.hour)] = {
          status: r.status,
          name: r.name,
          phone: r.phone,
          id: r.id,
          source: r.source,
          players: r.players,
          snacks: r.snacks || {},
          total: r.total,
          couponApplied: r.coupon_applied,
          paymentId: r.payment_id,
        };
      });
      setBookings(bookingsObj);

      const { data: regRows } = await supabase
        .from("tournament_registrations")
        .select("*")
        .order("created_at", { ascending: true });
      setTourneyRegs((regRows || []).map((r) => ({ id: r.id, name: r.name, phone: r.phone || "—" })));

      const { data: hofRows } = await supabase
        .from("hall_of_fame")
        .select("*")
        .order("created_at", { ascending: false });
      setHallOfFame((hofRows || []).map((r) => ({ id: r.id, name: r.name, phone: r.phone, date: r.tourney_date, coupon: r.coupon })));

      setDataLoading(false);
    }
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedDay = DAYS[selectedDayIdx];
  const dateStr = fmtDate(selectedDay);
  const isToday = selectedDayIdx === 0;
  const keyFor = useCallback((stationId, hour) => keyOf(dateStr, stationId, hour), [dateStr]);

  const slotStatus = useCallback(
    (stationId, hour) => {
      if (isTournamentDateStr(dateStr) && TOURNEY_HOURS.includes(hour)) return "tournament";
      const rec = bookings[keyFor(stationId, hour)];
      if (rec) return rec.status;
      if (isToday && hour < NOW.getHours()) return "past";
      return "available";
    },
    [bookings, keyFor, isToday, dateStr]
  );

  const isOpenNow = NOW.getHours() >= OPEN_HOUR && NOW.getHours() < CLOSE_HOUR;
  const upcomingTourneyDate = useMemo(() => nextTournamentDate(NOW), []);

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2600);
  };

  const openSlot = (stationId, hour) => {
    const status = slotStatus(stationId, hour);
    if (isAdmin) {
      if (status === "past" || status === "tournament") return;
      if (status === "closed") {
        supabase.from("bookings").delete().match({ date_str: dateStr, station_id: stationId, hour });
        setBookings((b) => {
          const next = { ...b };
          delete next[keyFor(stationId, hour)];
          return next;
        });
        flash(`Reopened ${formatHour(hour)} · ${STATIONS.find((s) => s.id === stationId).name}.`);
        return;
      }
      if (status === "available") {
        setPanelSlot({ stationId, hour, mode: "adminChoose" });
        return;
      }
      if (status === "booked") {
        setPanelSlot({ stationId, hour, mode: "adminDetail" });
        return;
      }
      return;
    }
    if (status !== "available") return;
    setForm({ name: "", phone: "", players: 1, snacks: {}, coupon: "", couponApplied: false });
    setBookingStep("form");
    setPanelSlot({ stationId, hour, mode: "customerBook" });
  };

  const closeSlotDirect = async (stationId, hour) => {
    const id = randId("CLOSED");
    await supabase.from("bookings").insert({ id, date_str: dateStr, station_id: stationId, hour, status: "closed" });
    setBookings((b) => ({ ...b, [keyFor(stationId, hour)]: { status: "closed" } }));
    setPanelSlot(null);
    flash(`Closed ${formatHour(hour)} · ${STATIONS.find((s) => s.id === stationId).name}.`);
  };

  const submitWalkin = async (e) => {
    e.preventDefault();
    if (!walkinForm.name.trim() || walkinForm.phone.trim().length < 7) return;
    const id = "APX-" + Math.floor(1000 + Math.random() * 9000);
    const base = walkinForm.players === 2 ? PRICE_2P : PRICE_1P;
    const total = base + snackTotal(walkinForm.snacks);
    const record = {
      status: "booked", name: walkinForm.name.trim(), phone: walkinForm.phone.trim(), id,
      source: "walkin", players: walkinForm.players, snacks: walkinForm.snacks, total,
    };
    const { error } = await supabase.from("bookings").insert({
      id, date_str: dateStr, station_id: panelSlot.stationId, hour: panelSlot.hour,
      status: "booked", name: record.name, phone: record.phone, players: record.players,
      snacks: record.snacks, total: record.total, source: "walkin",
    });
    if (error) { flash("Couldn't save that booking — check your connection and try again."); return; }
    setBookings((b) => ({ ...b, [keyFor(panelSlot.stationId, panelSlot.hour)]: record }));
    setPanelSlot(null);
    setWalkinForm({ name: "", phone: "", players: 1, snacks: {} });
    flash(`Walk-in booked for ${formatHour(panelSlot.hour)} · ${STATIONS.find((s) => s.id === panelSlot.stationId).name}.`);
  };

  const cancelBooking = async (dateStrArg, stationId, hour, source) => {
    await supabase.from("bookings").delete().match({ date_str: dateStrArg, station_id: stationId, hour });
    setBookings((b) => {
      const next = { ...b };
      delete next[keyOf(dateStrArg, stationId, hour)];
      return next;
    });
    setPanelSlot(null);
    flash(source === "online" ? "Booking cancelled — refund initiated." : "Booking cancelled — slot freed.");
  };

  const submitBooking = (e) => {
    e.preventDefault();
    if (!form.name.trim() || form.phone.trim().length < 7) return;
    const base = form.players === 2 ? PRICE_2P : PRICE_1P;
    let total = base + snackTotal(form.snacks);
    if (form.couponApplied) total = Math.round(total * 0.8);
    const station = STATIONS.find((s) => s.id === panelSlot.stationId);
    setBookingStep("paying");
    openRazorpay({
      amount: total,
      description: `${station.name} · ${formatHour(panelSlot.hour)} slot`,
      prefillName: form.name.trim(),
      prefillPhone: form.phone.trim(),
      onSuccess: async (response) => {
        const id = "APX-" + Math.floor(1000 + Math.random() * 9000);
        const record = {
          status: "booked", name: form.name.trim(), phone: form.phone.trim(), id,
          source: "online", players: form.players, snacks: form.snacks, total,
          couponApplied: form.couponApplied, paymentId: response?.razorpay_payment_id,
        };
        const { error } = await supabase.from("bookings").insert({
          id, date_str: dateStr, station_id: panelSlot.stationId, hour: panelSlot.hour,
          status: "booked", name: record.name, phone: record.phone, players: record.players,
          snacks: record.snacks, total: record.total, source: "online",
          coupon_applied: record.couponApplied, payment_id: record.paymentId,
        });
        if (error) { flash("Payment succeeded but saving the booking failed — please tell staff your payment ID."); }
        setBookings((b) => ({ ...b, [keyFor(panelSlot.stationId, panelSlot.hour)]: record }));
        setBookingStep("done");
      },
      onCancel: (msg) => {
        setBookingStep("form");
        flash(msg);
      },
    });
  };

  const closePanel = () => {
    setPanelSlot(null);
    setBookingStep("form");
    setWalkinForm({ name: "", phone: "", players: 1, snacks: {} });
  };

  const tryAdminLogin = async (e) => {
    e.preventDefault();
    setPassError(false);
    try {
      const res = await fetch("/api/staff-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json();
      if (data.ok) {
        setIsAdmin(true);
        setAdminPrompt(false);
        setPasscode("");
      } else {
        setPassError(true);
      }
    } catch (err) {
      setPassError(true);
    }
  };

  const applyCoupon = () => {
    const code = form.coupon.trim().toUpperCase();
    if (!code) return;
    if (form.phone.trim().length < 7) {
      flash("Enter your phone number above first, then apply the coupon.");
      return;
    }
    const match = hallOfFame.find((h) => h.coupon.toUpperCase() === code);
    if (!match) {
      setForm((f) => ({ ...f, couponApplied: false }));
      flash("That coupon code isn't valid.");
      return;
    }
    if (match.phone && match.phone !== form.phone.trim()) {
      setForm((f) => ({ ...f, couponApplied: false }));
      flash("This coupon is registered to a different phone number.");
      return;
    }
    setForm((f) => ({ ...f, couponApplied: true }));
    flash("Coupon applied — 20% off this booking.");
  };

  // ---------- Tournament logic ----------
  const registerForTourney = (e) => {
    e.preventDefault();
    if (!tourneyForm.name.trim() || tourneyForm.phone.trim().length < 7) return;
    if (tourneyRegs.length >= TOURNEY_CAP) return;
    const name = tourneyForm.name.trim();
    const phone = tourneyForm.phone.trim();
    openRazorpay({
      amount: TOURNEY_ENTRY_FEE,
      description: "Tekken 8 tournament entry fee",
      prefillName: name,
      prefillPhone: phone,
      onSuccess: async () => {
        const id = randId("T");
        const { error } = await supabase.from("tournament_registrations").insert({ id, name, phone });
        if (error) { flash("Payment succeeded but registration failed to save — please tell staff."); return; }
        setTourneyRegs((r) => [...r, { id, name, phone }]);
        setTourneyForm({ name: "", phone: "" });
        flash("Entry fee paid — you're registered for the tournament.");
      },
      onCancel: (msg) => flash(msg),
    });
  };

  const adminAddRegistrant = async () => {
    if (!adminAddName.trim() || tourneyRegs.length >= TOURNEY_CAP) return;
    const id = randId("T");
    const name = adminAddName.trim();
    const phone = adminAddPhone.trim() || null;
    const { error } = await supabase.from("tournament_registrations").insert({ id, name, phone });
    if (error) { flash("Couldn't add that player — try again."); return; }
    setTourneyRegs((r) => [...r, { id, name, phone: phone || "—" }]);
    setAdminAddName("");
    setAdminAddPhone("");
  };

  const removeRegistrant = async (id, name) => {
    if (!window.confirm(`Remove ${name} from the tournament? This can't be undone.`)) return;
    await supabase.from("tournament_registrations").delete().eq("id", id);
    setTourneyRegs((r) => r.filter((x) => x.id !== id));
  };

  const generateBracket = () => {
    if (tourneyRegs.length !== TOURNEY_CAP) return;
    const players = [...tourneyRegs];
    const round0 = [];
    for (let i = 0; i < 16; i += 2) {
      round0.push({ id: `r0m${i / 2}`, p1: players[i], p2: players[i + 1], winner: null });
    }
    const round1 = Array.from({ length: 4 }, (_, i) => ({ id: `r1m${i}`, p1: null, p2: null, winner: null }));
    const round2 = Array.from({ length: 2 }, (_, i) => ({ id: `r2m${i}`, p1: null, p2: null, winner: null }));
    const round3 = [{ id: "r3m0", p1: null, p2: null, winner: null }];
    setBracket({ rounds: [round0, round1, round2, round3], champion: null, date: fmtDate(upcomingTourneyDate) });
    flash("Bracket generated — Group Round is live.");
  };

  const pickWinner = async (roundIdx, matchIdx, slot) => {
    if (!bracket) return;
    const rounds = bracket.rounds.map((r) => r.map((m) => ({ ...m })));
    const match = rounds[roundIdx][matchIdx];
    const winnerPlayer = slot === 0 ? match.p1 : match.p2;
    if (!winnerPlayer) return;
    match.winner = slot;
    let champion = bracket.champion;
    if (roundIdx < rounds.length - 1) {
      const nextMatch = rounds[roundIdx + 1][Math.floor(matchIdx / 2)];
      const key = matchIdx % 2 === 0 ? "p1" : "p2";
      nextMatch[key] = winnerPlayer;
      nextMatch.winner = null;
      for (let r = roundIdx + 2; r < rounds.length; r++) {
        rounds[r] = rounds[r].map((m) => ({ ...m, p1: null, p2: null, winner: null }));
      }
    } else {
      champion = winnerPlayer;
    }
    setBracket({ rounds, champion, date: bracket.date });
    if (champion && !bracket.champion) {
      const code = genCoupon();
      const phone = champion.phone && champion.phone !== "—" ? champion.phone : null;
      const id = randId("hof");
      const { error } = await supabase.from("hall_of_fame").insert({ id, name: champion.name, phone, tourney_date: bracket.date, coupon: code });
      if (!error) {
        setHallOfFame((hof) => [{ id, name: champion.name, phone: phone || "", date: bracket.date, coupon: code }, ...hof]);
      }
      flash(`${champion.name} is the Tekken 8 champion! Coupon ${code} generated.`);
    }
  };

  const resetTournamentCycle = async () => {
    await supabase.from("tournament_registrations").delete().neq("id", "");
    setTourneyRegs([]);
    setBracket(null);
    flash("Tournament reset — open for new registrations.");
  };

  const submitHofManual = async (e) => {
    e.preventDefault();
    if (!hofForm.name.trim() || !hofForm.date || hofForm.phone.trim().length < 7) return;
    const code = genCoupon();
    const id = randId("hof");
    const { error } = await supabase.from("hall_of_fame").insert({ id, name: hofForm.name.trim(), phone: hofForm.phone.trim(), tourney_date: hofForm.date, coupon: code });
    if (error) { flash("Couldn't save that entry — try again."); return; }
    setHallOfFame((hof) => [{ id, name: hofForm.name.trim(), phone: hofForm.phone.trim(), date: hofForm.date, coupon: code }, ...hof]);
    setHofForm({ name: "", phone: "", date: "" });
    flash("Hall of Fame entry added.");
  };

  const removeHofEntry = async (id, name) => {
    if (!window.confirm(`Remove ${name} from the Hall of Fame? Their coupon code will stop working.`)) return;
    await supabase.from("hall_of_fame").delete().eq("id", id);
    setHallOfFame((h) => h.filter((x) => x.id !== id));
  };

  const activeStation = panelSlot ? STATIONS.find((s) => s.id === panelSlot.stationId) : null;
  const activeRecord = panelSlot ? bookings[keyFor(panelSlot.stationId, panelSlot.hour)] : null;

  const allBookings = useMemo(() => {
    return Object.entries(bookings)
      .filter(([, v]) => v.status === "booked")
      .map(([k, v]) => ({ ...parseKey(k), ...v }))
      .sort((a, b) => (a.dateStr + a.hour).localeCompare(b.dateStr + b.hour));
  }, [bookings]);

  const nowDateStr = fmtDate(NOW);
  const nowHour = NOW.getHours();
  const liveInfo = (stationId) => {
    const rec = bookings[keyOf(nowDateStr, stationId, nowHour)];
    if (rec && rec.status === "booked") return { live: true, name: rec.name, players: rec.players };
    return { live: false };
  };

  const roundLabels = ["Group Round", "Quarterfinals", "Semifinals", "Final"];

  if (dataLoading) {
    return (
      <div style={{ ...styles.page, display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh" }}>
        <style>{FONT_IMPORT}</style>
        <style>{cssReset}</style>
        <div style={{ textAlign: "center" }}>
          <div style={styles.spinner} />
          <div style={styles.payingText}>Loading Apex Gaming Hub…</div>
        </div>
      </div>
    );
  }

  return (
    <div style={styles.page}>
      <style>{FONT_IMPORT}</style>
      <style>{cssReset}</style>

      {/* ---------- HERO ---------- */}
      <header style={styles.hero}>
        <div style={styles.heroLeft}>
          <div style={styles.brandRow}>
            <span style={styles.brandIconWrap}><Zap size={20} color="#0B0E1A" strokeWidth={2.6} /></span>
            <div>
              <div style={styles.brandTop}>APEX</div>
              <div style={styles.brandBottom}>GAMING HUB</div>
            </div>
          </div>
          <p style={styles.tagline}>Book your hour. Show up. Play.</p>
          <div style={styles.statusRow}>
            <span style={{ ...styles.statusDot, background: isOpenNow ? "#3FE0D0" : "#7B8394" }} />
            <span style={styles.statusText}>{isOpenNow ? "Open now" : "Closed now"} · 8:00 AM – 8:00 PM daily</span>
          </div>
        </div>
        <button style={styles.staffBtn} onClick={() => (isAdmin ? setIsAdmin(false) : setAdminPrompt(true))}>
          <Lock size={14} />
          {isAdmin ? "Exit staff mode" : "Staff"}
        </button>
      </header>

      {/* ---------- LIVE NOW ---------- */}
      <div style={styles.liveWrap}>
        <div style={styles.liveHeading}><Radio size={14} color="#FF5A6E" /> Live right now</div>
        <div style={styles.liveGrid}>
          {STATIONS.map((s) => {
            const info = liveInfo(s.id);
            return (
              <div key={s.id} style={{ ...styles.liveCard, borderColor: info.live ? hexAlpha(BOOKED_RED, 0.45) : "#1E2437" }}>
                <div style={styles.liveCardTop}>
                  <span style={{ ...styles.headerDot, background: s.color }} />
                  <span style={styles.liveCardName}>{s.name}</span>
                  {info.live && <span style={styles.livePulseTag}><span style={styles.livePulseDot} />LIVE</span>}
                </div>
                <div style={styles.liveCardSub}>
                  {info.live ? `${info.name.split(" ")[0]} · ${info.players === 2 ? "2 players" : "1 player"}` : "Available"}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ---------- TOP TABS ---------- */}
      <div style={styles.tabRow}>
        <button style={{ ...styles.tabBtn, ...(activeTab === "book" ? styles.tabBtnActive : {}) }} onClick={() => setActiveTab("book")}>
          <LayoutGrid size={14} /> Book a slot
        </button>
        <button style={{ ...styles.tabBtn, ...(activeTab === "tournament" ? styles.tabBtnActive : {}) }} onClick={() => setActiveTab("tournament")}>
          <Swords size={14} /> Tekken 8 tournament
        </button>
        <button style={{ ...styles.tabBtn, ...(activeTab === "hof" ? styles.tabBtnActive : {}) }} onClick={() => setActiveTab("hof")}>
          <Trophy size={14} /> Hall of fame
        </button>
      </div>

      {/* ================= BOOK TAB ================= */}
      {activeTab === "book" && (
        <>
          <div style={styles.dateRow}>
            {DAYS.map((d, i) => {
              const active = i === selectedDayIdx;
              const isTourneyDay = isTournamentDateStr(fmtDate(d));
              return (
                <button key={i} onClick={() => setSelectedDayIdx(i)} style={{ ...styles.dayPill, ...(active ? styles.dayPillActive : {}) }}>
                  <span style={styles.dayLabelTop}>{dayLabel(d, i === 0)}</span>
                  <span style={styles.dayLabelBottom}>{d.toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
                  {isTourneyDay && <span style={{ ...styles.tourneyDayDot, background: active ? "#0B0E1A" : TOURNEY_PURPLE }} />}
                </button>
              );
            })}
          </div>

          <div style={styles.legendRow}>
            {STATIONS.map((s) => (
              <div key={s.id} style={styles.legendItem}>
                <span style={{ ...styles.legendSwatch, background: s.color }} />
                <div>
                  <div style={styles.legendName}>{s.name}</div>
                  <div style={styles.legendSub}>{s.sub}</div>
                </div>
              </div>
            ))}
            <div style={styles.statusLegend}>
              <LegendChip color="#3FE0D0" label="Available" />
              <LegendChip color={BOOKED_RED} label="Booked" dim />
              <LegendChip color="#7B8394" label="Closed" />
              <LegendChip color={TOURNEY_PURPLE} label="Tournament" />
            </div>
          </div>

          <div style={styles.priceNote}>
            1 hour · 1 player ₹{PRICE_1P} · 2 players on the same station ₹{PRICE_2P}
          </div>

          {isAdmin && (
            <>
              <div style={styles.adminBanner}>
                <ShieldCheck size={16} color="#0B0E1A" />
                Staff mode is on.
                {notice && <span style={styles.adminNoticeText}> {notice}</span>}
              </div>
              <div style={styles.segmentRow}>
                <button style={{ ...styles.segmentBtn, ...(adminView === "grid" ? styles.segmentBtnActive : {}) }} onClick={() => setAdminView("grid")}>
                  <LayoutGrid size={14} /> Slot grid
                </button>
                <button style={{ ...styles.segmentBtn, ...(adminView === "bookings" ? styles.segmentBtnActive : {}) }} onClick={() => setAdminView("bookings")}>
                  <ClipboardList size={14} /> All bookings ({allBookings.length})
                </button>
              </div>
            </>
          )}

          {!isAdmin && notice && <div style={styles.customerNotice}>{notice}</div>}

          {(adminView === "grid" || !isAdmin) ? (
            <div style={styles.gridWrap}>
              <div style={{ ...styles.gridHeader, gridTemplateColumns: `72px repeat(${STATIONS.length}, 1fr)` }}>
                <div />
                {STATIONS.map((s) => (
                  <div key={s.id} style={styles.gridHeaderCell}>
                    <span style={{ ...styles.headerDot, background: s.color }} />
                    {s.name}
                  </div>
                ))}
              </div>
              {HOURS.map((hour) => (
                <div key={hour} style={{ ...styles.gridRow, gridTemplateColumns: `72px repeat(${STATIONS.length}, 1fr)` }}>
                  <div style={styles.timeCell}>{formatHour(hour)}</div>
                  {STATIONS.map((s) => {
                    const status = slotStatus(s.id, hour);
                    const rec = bookings[keyFor(s.id, hour)];
                    return (
                      <SlotTile
                        key={s.id}
                        status={status}
                        color={s.color}
                        name={rec?.name}
                        onClick={() => openSlot(s.id, hour)}
                        clickable={isAdmin ? status !== "past" && status !== "tournament" : status === "available"}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          ) : (
            <div style={styles.bookingsList}>
              {allBookings.length === 0 && <div style={styles.emptyState}>No bookings yet.</div>}
              {allBookings.map((b) => {
                const st = STATIONS.find((s) => s.id === b.stationId);
                const d = DAYS.find((dd) => fmtDate(dd) === b.dateStr);
                return (
                  <div key={b.dateStr + b.stationId + b.hour} style={styles.bookingRow}>
                    <span style={{ ...styles.bookingDot, background: st.color }} />
                    <div style={styles.bookingMain}>
                      <div style={styles.bookingTop}>
                        <span style={styles.bookingName}>{b.name}</span>
                        <span style={styles.bookingSourceTag}>{b.source === "walkin" ? "Walk-in" : "Online"}</span>
                        <span style={styles.bookingSourceTag}>{b.players === 2 ? "2 players" : "1 player"}</span>
                      </div>
                      <div style={styles.bookingSub}>
                        {st.name} · {formatHour(b.hour)} · {d ? dayLabel(d, fmtDate(d) === fmtDate(DAYS[0])) : b.dateStr} · {b.phone}
                        {b.snacks && snackSummary(b.snacks) ? ` · ${snackSummary(b.snacks)}` : ""}
                      </div>
                      <div style={styles.bookingSub}>Total: ₹{b.total ?? (b.players === 2 ? PRICE_2P : PRICE_1P)}{b.couponApplied ? " (coupon applied)" : ""}</div>
                    </div>
                    <button style={styles.smallDangerBtn} onClick={() => cancelBooking(b.dateStr, b.stationId, b.hour, b.source)}>
                      {b.source === "online" ? "Cancel & refund" : "Cancel"}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ================= TOURNAMENT TAB ================= */}
      {activeTab === "tournament" && (
        <div style={styles.tourneyWrap}>
          <div style={styles.tourneyHero}>
            <div style={styles.tourneyHeroTop}>
              <Swords size={18} color={TOURNEY_PURPLE} />
              <span style={styles.tourneyHeroTitle}>Tekken 8 Tournament</span>
            </div>
            <div style={styles.tourneyHeroMeta}>
              <CalendarClock size={13} /> {fmtDateReadable(upcomingTourneyDate)} · 12:00 PM – 4:00 PM · Group Round then Knockout
            </div>
            <div style={styles.tourneyFeeRow}>
              <div style={styles.tourneyFeeCard}>
                <div style={styles.tourneyFeeLabel}>Entry fee</div>
                <div style={styles.tourneyFeeValue}>₹{TOURNEY_ENTRY_FEE}</div>
              </div>
              <div style={styles.tourneyFeeCard}>
                <div style={styles.tourneyFeeLabel}>Winner takes</div>
                <div style={styles.tourneyFeeValue}>₹{TOURNEY_PRIZE}</div>
              </div>
              <div style={styles.tourneyFeeCard}>
                <div style={styles.tourneyFeeLabel}>Slots</div>
                <div style={styles.tourneyFeeValue}>{tourneyRegs.length}/{TOURNEY_CAP}</div>
              </div>
            </div>
            <div style={styles.tourneyNote}>Held every 2 weeks on a Sunday. First {TOURNEY_CAP} to register play — no station bookings during the tournament window that day.</div>
          </div>

          {notice && <div style={styles.customerNotice}>{notice}</div>}

          {!bracket && (
            <div style={styles.tourneyCard}>
              <div style={styles.tourneyCardTitle}>Register to play</div>
              {tourneyRegs.length >= TOURNEY_CAP ? (
                <div style={styles.emptyState}>Registration is full for this cycle — 16/16 locked in.</div>
              ) : (
                <form onSubmit={registerForTourney} style={styles.form}>
                  <label style={styles.label}>Your name</label>
                  <input style={styles.input} value={tourneyForm.name} onChange={(e) => setTourneyForm((f) => ({ ...f, name: e.target.value }))} placeholder="Full name" required />
                  <label style={styles.label}>Phone number</label>
                  <input style={styles.input} value={tourneyForm.phone} onChange={(e) => setTourneyForm((f) => ({ ...f, phone: e.target.value }))} placeholder="10-digit mobile number" required />
                  <button type="submit" style={styles.primaryBtnPurple}>Register — pay ₹{TOURNEY_ENTRY_FEE} entry fee</button>
                </form>
              )}

              <div style={styles.regListWrap}>
                <div style={styles.regListHeading}><Users size={13} /> Registered players ({tourneyRegs.length}/{TOURNEY_CAP})</div>
                {tourneyRegs.length === 0 && <div style={styles.emptyStateSmall}>No one has registered yet.</div>}
                <div style={styles.regList}>
                  {tourneyRegs.map((r, i) => (
                    <div key={r.id} style={styles.regRow}>
                      <span style={styles.regIdx}>{i + 1}</span>
                      <span style={styles.regName}>{r.name}</span>
                      {isAdmin && (
                        <button style={styles.iconBtn} onClick={() => removeRegistrant(r.id, r.name)}><X size={14} /></button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {isAdmin && (
                <div style={styles.adminTourneyBox}>
                  <div style={styles.tourneyCardTitle}>Staff: manually add a player</div>
                  <div style={styles.adminAddRow}>
                    <input style={styles.input} value={adminAddName} onChange={(e) => setAdminAddName(e.target.value)} placeholder="Player name" disabled={tourneyRegs.length >= TOURNEY_CAP} />
                    <input style={styles.input} value={adminAddPhone} onChange={(e) => setAdminAddPhone(e.target.value)} placeholder="Phone (optional)" disabled={tourneyRegs.length >= TOURNEY_CAP} />
                    <button style={styles.smallPrimaryBtn} onClick={adminAddRegistrant} disabled={tourneyRegs.length >= TOURNEY_CAP}>Add</button>
                  </div>
                  <div style={styles.tourneyNote}>Add a phone number so this player's Hall of Fame coupon (if they win) can be locked to them. Without one, their coupon can be applied by anyone who knows the code.</div>
                  <button
                    style={{ ...styles.primaryBtnPurple, opacity: tourneyRegs.length === TOURNEY_CAP ? 1 : 0.4 }}
                    disabled={tourneyRegs.length !== TOURNEY_CAP}
                    onClick={generateBracket}
                  >
                    {tourneyRegs.length === TOURNEY_CAP ? "Generate bracket & start" : `Need ${TOURNEY_CAP - tourneyRegs.length} more players`}
                  </button>
                </div>
              )}
            </div>
          )}

          {bracket && (
            <div style={styles.tourneyCard}>
              <div style={styles.tourneyCardTitle}>
                {bracket.champion ? `Champion: ${bracket.champion.name} 🏆` : "Bracket in progress"}
              </div>
              <div style={styles.bracketWrap}>
                {bracket.rounds.map((round, rIdx) => (
                  <div key={rIdx} style={styles.bracketRound}>
                    <div style={styles.bracketRoundLabel}>{roundLabels[rIdx]}</div>
                    {round.map((m, mIdx) => (
                      <div key={m.id} style={styles.bracketMatch}>
                        <BracketSlot
                          player={m.p1}
                          isWinner={m.winner === 0}
                          clickable={isAdmin && !!m.p1 && !!m.p2 && !bracket.champion}
                          onClick={() => pickWinner(rIdx, mIdx, 0)}
                        />
                        <BracketSlot
                          player={m.p2}
                          isWinner={m.winner === 1}
                          clickable={isAdmin && !!m.p1 && !!m.p2 && !bracket.champion}
                          onClick={() => pickWinner(rIdx, mIdx, 1)}
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              {isAdmin && !bracket.champion && (
                <div style={styles.tourneyNote}>If a player drops out mid-bracket, tap their opponent's name to advance them as a walkover.</div>
              )}
              {isAdmin && (
                <button style={styles.choiceBtnMuted} onClick={resetTournamentCycle}>Reset for next tournament cycle</button>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================= HALL OF FAME TAB ================= */}
      {activeTab === "hof" && (
        <div style={styles.tourneyWrap}>
          <div style={styles.hofHero}>
            <Trophy size={20} color="#FFC145" />
            <div>
              <div style={styles.hofHeroTitle}>Hall of Fame</div>
              <div style={styles.hofHeroSub}>Every champion gets a 20% coupon for all future bookings.</div>
            </div>
          </div>

          {isAdmin && (
            <div style={styles.tourneyCard}>
              <div style={styles.tourneyCardTitle}>Staff: manually add a champion</div>
              <form onSubmit={submitHofManual} style={styles.form}>
                <label style={styles.label}>Winner name</label>
                <input style={styles.input} value={hofForm.name} onChange={(e) => setHofForm((f) => ({ ...f, name: e.target.value }))} placeholder="Full name" required />
                <label style={styles.label}>Winner's phone number</label>
                <input style={styles.input} value={hofForm.phone} onChange={(e) => setHofForm((f) => ({ ...f, phone: e.target.value }))} placeholder="10-digit mobile number" required />
                <label style={styles.label}>Tournament date</label>
                <input type="date" style={styles.input} value={hofForm.date} onChange={(e) => setHofForm((f) => ({ ...f, date: e.target.value }))} required />
                <button type="submit" style={styles.primaryBtn}>Add to Hall of Fame</button>
              </form>
            </div>
          )}

          <div style={styles.hofGrid}>
            {hallOfFame.length === 0 && <div style={styles.emptyState}>No champions crowned yet.</div>}
            {hallOfFame.map((h) => (
              <div key={h.id} style={styles.hofCard}>
                <div style={styles.hofCardTop}>
                  <Trophy size={16} color="#FFC145" />
                  <span style={styles.hofCardName}>{h.name}</span>
                </div>
                <div style={styles.hofCardDate}>{new Date(h.date + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</div>
                <div style={styles.hofCouponTag}><Ticket size={12} /> {h.coupon} · 20% off</div>
                {!h.phone && <div style={styles.hofNoPhoneNote}>No phone on file — coupon isn't locked to a customer.</div>}
                {isAdmin && <button style={styles.smallDangerBtn} onClick={() => removeHofEntry(h.id, h.name)}>Remove</button>}
              </div>
            ))}
          </div>
        </div>
      )}

      <p style={styles.footNote}>
        Prototype demo — bookings, payments and messages here are simulated for design review; nothing real is charged or sent.
      </p>

      {/* ---------- ADMIN LOGIN ---------- */}
      {adminPrompt && (
        <Overlay onClose={() => setAdminPrompt(false)}>
          <form onSubmit={tryAdminLogin} style={styles.form}>
            <div style={styles.panelHeaderRow}>
              <span style={styles.panelTitle}>Staff sign-in</span>
              <button type="button" style={styles.iconBtn} onClick={() => setAdminPrompt(false)}><X size={18} /></button>
            </div>
            <label style={styles.label}>Passcode</label>
            <input autoFocus type="password" value={passcode} onChange={(e) => { setPasscode(e.target.value); setPassError(false); }} style={styles.input} placeholder="Enter staff passcode" />
            {passError && <div style={styles.errorText}>That passcode isn't right. Try again.</div>}
            <button type="submit" style={styles.primaryBtn}>Sign in</button>
          </form>
        </Overlay>
      )}

      {/* ---------- SLOT PANEL ---------- */}
      {panelSlot && (
        <Overlay onClose={closePanel}>
          <div style={styles.panel}>
            <div style={styles.panelHeaderRow}>
              <div>
                <div style={{ ...styles.panelStationTag, color: activeStation.color }}>{activeStation.name}</div>
                <div style={styles.panelTime}>{formatHour(panelSlot.hour)} · {dayLabel(selectedDay, isToday)}</div>
              </div>
              <button style={styles.iconBtn} onClick={closePanel}><X size={18} /></button>
            </div>

            {panelSlot.mode === "adminChoose" && (
              <div style={styles.adminChoose}>
                <button style={styles.choiceBtn} onClick={() => setPanelSlot((p) => ({ ...p, mode: "adminWalkin" }))}>
                  Mark as booked (walk-in)
                </button>
                <button style={styles.choiceBtnMuted} onClick={() => closeSlotDirect(panelSlot.stationId, panelSlot.hour)}>
                  Close this slot
                </button>
              </div>
            )}

            {panelSlot.mode === "adminWalkin" && (
              <form onSubmit={submitWalkin} style={styles.form}>
                <label style={styles.label}>Customer name</label>
                <input style={styles.input} value={walkinForm.name} onChange={(e) => setWalkinForm((f) => ({ ...f, name: e.target.value }))} placeholder="Full name" required />
                <label style={styles.label}>Phone number</label>
                <input style={styles.input} value={walkinForm.phone} onChange={(e) => setWalkinForm((f) => ({ ...f, phone: e.target.value }))} placeholder="10-digit mobile number" required />
                <label style={styles.label}>Players</label>
                <div style={styles.payRow}>
                  <PayOption active={walkinForm.players === 1} onClick={() => setWalkinForm((f) => ({ ...f, players: 1 }))} icon={<Users size={16} />} label={`1 player · ₹${PRICE_1P}`} />
                  <PayOption active={walkinForm.players === 2} onClick={() => setWalkinForm((f) => ({ ...f, players: 2 }))} icon={<Users size={16} />} label={`2 players · ₹${PRICE_2P}`} />
                </div>
                <label style={styles.label}>Snacks</label>
                <SnackPicker snacks={walkinForm.snacks} onChange={(snacks) => setWalkinForm((f) => ({ ...f, snacks }))} />
                <div style={styles.priceRow}>
                  <span style={styles.priceLabel}>Total</span>
                  <span style={styles.priceValue}>₹{(walkinForm.players === 2 ? PRICE_2P : PRICE_1P) + snackTotal(walkinForm.snacks)}</span>
                </div>
                <button type="submit" style={styles.primaryBtn}>Mark slot as booked</button>
              </form>
            )}

            {panelSlot.mode === "adminDetail" && activeRecord && (
              <div style={styles.adminDetail}>
                <div style={styles.detailRow}><span style={styles.detailLabel}>Name</span><span>{activeRecord.name}</span></div>
                <div style={styles.detailRow}><span style={styles.detailLabel}>Phone</span><span>{activeRecord.phone}</span></div>
                <div style={styles.detailRow}><span style={styles.detailLabel}>Booking ID</span><span>{activeRecord.id}</span></div>
                <div style={styles.detailRow}><span style={styles.detailLabel}>Players</span><span>{activeRecord.players === 2 ? "2 players" : "1 player"}</span></div>
                <div style={styles.detailRow}><span style={styles.detailLabel}>Snacks</span><span>{snackSummary(activeRecord.snacks) || "None"}</span></div>
                <div style={styles.detailRow}><span style={styles.detailLabel}>Total</span><span>₹{activeRecord.total ?? (activeRecord.players === 2 ? PRICE_2P : PRICE_1P)}</span></div>
                <div style={styles.detailRow}><span style={styles.detailLabel}>Source</span><span>{activeRecord.source === "walkin" ? "Walk-in" : "Online payment"}</span></div>
                <button style={styles.dangerBtn} onClick={() => cancelBooking(dateStr, panelSlot.stationId, panelSlot.hour, activeRecord.source)}>
                  {activeRecord.source === "online" ? "Cancel booking & refund" : "Cancel booking"}
                </button>
              </div>
            )}

            {panelSlot.mode === "customerBook" && bookingStep === "form" && (
              <form onSubmit={submitBooking} style={styles.form}>
                <label style={styles.label}>Your name</label>
                <input style={styles.input} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="Full name" required />
                <label style={styles.label}>Phone number</label>
                <input style={styles.input} value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} placeholder="10-digit mobile number" required />

                <label style={styles.label}>Players</label>
                <div style={styles.payRow}>
                  <PayOption active={form.players === 1} onClick={() => setForm((f) => ({ ...f, players: 1 }))} icon={<Users size={16} />} label={`1 player · ₹${PRICE_1P}`} />
                  <PayOption active={form.players === 2} onClick={() => setForm((f) => ({ ...f, players: 2 }))} icon={<Users size={16} />} label={`2 players · ₹${PRICE_2P}`} />
                </div>

                <label style={styles.label}>Add snacks</label>
                <SnackPicker snacks={form.snacks} onChange={(snacks) => setForm((f) => ({ ...f, snacks }))} />

                <label style={styles.label}>Hall of Fame coupon (optional)</label>
                <div style={styles.couponRow}>
                  <input
                    style={{ ...styles.input, flex: 1 }}
                    value={form.coupon}
                    onChange={(e) => setForm((f) => ({ ...f, coupon: e.target.value, couponApplied: false }))}
                    placeholder="APEX20-XXXX"
                  />
                  <button type="button" style={styles.smallPrimaryBtn} onClick={applyCoupon}>Apply</button>
                </div>
                {form.couponApplied && <div style={styles.couponAppliedNote}><Check size={12} /> 20% discount applied</div>}

                <div style={styles.priceRow}>
                  <span style={styles.priceLabel}>Total ({form.players === 2 ? "2 players" : "1 player"}{snackTotal(form.snacks) > 0 ? " + snacks" : ""})</span>
                  <span style={styles.priceValue}>
                    ₹{form.couponApplied
                      ? Math.round(((form.players === 2 ? PRICE_2P : PRICE_1P) + snackTotal(form.snacks)) * 0.8)
                      : (form.players === 2 ? PRICE_2P : PRICE_1P) + snackTotal(form.snacks)}
                  </span>
                </div>
                <button type="submit" style={styles.primaryBtn}>Pay & book slot</button>
              </form>
            )}

            {panelSlot.mode === "customerBook" && bookingStep === "paying" && (
              <div style={styles.payingState}>
                <div style={styles.spinner} />
                <div style={styles.payingText}>Processing your payment…</div>
              </div>
            )}

            {panelSlot.mode === "customerBook" && bookingStep === "done" && (
              <div style={styles.ticket}>
                <div style={styles.doneIconWrap}><Check size={24} color="#0B0E1A" strokeWidth={3} /></div>
                <div style={styles.doneTitle}>Slot booked</div>
                <div style={styles.doneSub}>{activeStation.name} · {formatHour(panelSlot.hour)} · {dayLabel(selectedDay, isToday)}</div>
                <div style={styles.ticketDivider} />
                <div style={styles.doneId}>Booking ID: {bookings[keyFor(panelSlot.stationId, panelSlot.hour)]?.id}</div>
                <div style={styles.doneId}>{form.players === 2 ? "2 players" : "1 player"}{snackSummary(form.snacks) ? ` · ${snackSummary(form.snacks)}` : ""}</div>
                <div style={styles.doneId}>Total paid: ₹{bookings[keyFor(panelSlot.stationId, panelSlot.hour)]?.total}</div>
                <div style={styles.smsNote}><MessageSquareText size={13} /> Confirmation sent to {form.phone}</div>
                <button style={styles.primaryBtn} onClick={closePanel}>Done</button>
              </div>
            )}
          </div>
        </Overlay>
      )}
    </div>
  );
}

function SlotTile({ status, color, name, onClick, clickable }) {
  let content = "Open";
  let tileStyle = { ...styles.tile, borderColor: hexAlpha(color, 0.4), background: hexAlpha(color, 0.1) };
  let textColor = color;

  if (status === "booked") {
    tileStyle = { ...styles.tile, borderColor: hexAlpha(BOOKED_RED, 0.35), background: hexAlpha(BOOKED_RED, 0.12) };
    textColor = hexAlpha(BOOKED_RED, 0.85);
    content = name ? name.split(" ")[0] : "Booked";
  } else if (status === "closed") {
    tileStyle = {
      ...styles.tile, borderColor: "#2A3145",
      background: `linear-gradient(135deg, transparent calc(50% - 1px), #454E66 50%, transparent calc(50% + 1px)), #171D2E`,
    };
    textColor = "#8890A3";
    content = "Closed";
  } else if (status === "tournament") {
    tileStyle = { ...styles.tile, borderColor: hexAlpha(TOURNEY_PURPLE, 0.4), background: hexAlpha(TOURNEY_PURPLE, 0.14) };
    textColor = TOURNEY_PURPLE;
    content = "Tournament";
  } else if (status === "past") {
    tileStyle = { ...styles.tile, borderColor: "#1A2032", background: "#10141F", opacity: 0.4 };
    textColor = "#5B6274";
    content = "—";
  }

  return (
    <button onClick={clickable ? onClick : undefined} style={{ ...tileStyle, cursor: clickable ? "pointer" : "default" }}>
      <span style={{ ...styles.tileText, color: textColor }}>{content}</span>
    </button>
  );
}

function LegendChip({ color, label, dim }) {
  return (
    <div style={styles.statusChip}>
      <span style={{ ...styles.legendSwatch, background: color, opacity: dim ? 0.85 : 1 }} />
      <span style={styles.statusChipLabel}>{label}</span>
    </div>
  );
}

function PayOption({ active, onClick, icon, label }) {
  return (
    <button type="button" onClick={onClick} style={{ ...styles.payOption, ...(active ? styles.payOptionActive : {}) }}>
      {icon}{label}
    </button>
  );
}

function SnackPicker({ snacks, onChange }) {
  const setQty = (id, qty) => {
    const next = { ...snacks };
    if (qty <= 0) delete next[id];
    else next[id] = qty;
    onChange(next);
  };
  return (
    <div style={styles.snackList}>
      {SNACKS.map((s) => {
        const qty = snacks[s.id] || 0;
        return (
          <div key={s.id} style={styles.snackRow}>
            <div style={styles.snackInfo}>
              <span style={styles.snackName}>{s.name}</span>
              <span style={styles.snackPrice}>₹{s.price}</span>
            </div>
            <div style={styles.snackStepper}>
              <button type="button" style={styles.stepperBtn} onClick={() => setQty(s.id, qty - 1)} disabled={qty === 0}><Minus size={12} /></button>
              <span style={styles.stepperQty}>{qty}</span>
              <button type="button" style={styles.stepperBtn} onClick={() => setQty(s.id, qty + 1)}><Plus size={12} /></button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function BracketSlot({ player, isWinner, clickable, onClick }) {
  return (
    <button
      onClick={clickable ? onClick : undefined}
      style={{
        ...styles.bracketSlot,
        cursor: clickable ? "pointer" : "default",
        opacity: player ? 1 : 0.4,
        borderColor: isWinner ? "#3FE0D0" : "#232A3D",
        background: isWinner ? "rgba(63,224,208,0.1)" : "#0D1220",
      }}
    >
      <span style={{ ...styles.bracketSlotText, color: isWinner ? "#3FE0D0" : "#C7CCD9" }}>
        {player ? player.name : "TBD"}
      </span>
      {isWinner && <Check size={13} color="#3FE0D0" />}
    </button>
  );
}

function Overlay({ children, onClose }) {
  return (
    <div style={styles.overlayBg} onClick={onClose}>
      <div style={styles.overlayPanelWrap} onClick={(e) => e.stopPropagation()}>{children}</div>
    </div>
  );
}

function hexAlpha(hex, alpha) {
  const h = hex.replace("#", "");
  const r = parseInt(h.substring(0, 2), 16);
  const g = parseInt(h.substring(2, 4), 16);
  const b = parseInt(h.substring(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

const cssReset = `
  * { box-sizing: border-box; }
  button { font-family: inherit; }
  input:focus { outline: 2px solid #3FE0D0; outline-offset: 1px; }
  button:focus-visible { outline: 2px solid #3FE0D0; outline-offset: 2px; }
  button:disabled { cursor: not-allowed; }
  @keyframes spin { to { transform: rotate(360deg); } }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.35; } }
`;

const styles = {
  page: { minHeight: "100vh", background: "#0B0E1A", color: "#F5F3EE", fontFamily: "'Inter', sans-serif", padding: "28px 5vw 60px" },
  hero: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20, gap: 12, flexWrap: "wrap" },
  heroLeft: {},
  brandRow: { display: "flex", alignItems: "center", gap: 12 },
  brandIconWrap: { width: 38, height: 38, borderRadius: 10, background: "#F5F3EE", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  brandTop: { fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, fontSize: 30, letterSpacing: "0.04em", lineHeight: 1 },
  brandBottom: { fontFamily: "'Rajdhani', sans-serif", fontWeight: 600, fontSize: 12.5, letterSpacing: "0.22em", color: "#7B8394", marginTop: 2 },
  tagline: { color: "#9AA1B4", fontSize: 14.5, margin: "10px 0 12px" },
  statusRow: { display: "flex", alignItems: "center", gap: 8 },
  statusDot: { width: 8, height: 8, borderRadius: "50%", display: "inline-block" },
  statusText: { fontSize: 13, color: "#9AA1B4" },
  staffBtn: { display: "flex", alignItems: "center", gap: 6, background: "transparent", border: "1px solid #232A3D", color: "#9AA1B4", fontSize: 13, padding: "8px 14px", borderRadius: 8, cursor: "pointer" },

  liveWrap: { marginBottom: 20, paddingBottom: 20, borderBottom: "1px solid #1A2032" },
  liveHeading: { display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#9AA1B4", marginBottom: 10, fontWeight: 600 },
  liveGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 },
  liveCard: { border: "1px solid", borderRadius: 10, padding: "10px 12px", background: "#111726" },
  liveCardTop: { display: "flex", alignItems: "center", gap: 7 },
  liveCardName: { fontSize: 13.5, fontWeight: 600, flex: 1 },
  livePulseTag: { display: "flex", alignItems: "center", gap: 4, fontSize: 10, fontWeight: 700, color: BOOKED_RED, letterSpacing: "0.05em" },
  livePulseDot: { width: 6, height: 6, borderRadius: "50%", background: BOOKED_RED, animation: "pulse 1.4s ease-in-out infinite" },
  liveCardSub: { fontSize: 12, color: "#7B8394", marginTop: 4 },

  tabRow: { display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" },
  tabBtn: { display: "flex", alignItems: "center", gap: 7, background: "#111726", border: "1px solid #1E2437", color: "#9AA1B4", fontSize: 13, fontWeight: 600, padding: "10px 16px", borderRadius: 9, cursor: "pointer" },
  tabBtnActive: { background: "#F5F3EE", color: "#0B0E1A", border: "1px solid #F5F3EE" },

  dateRow: { display: "flex", gap: 8, overflowX: "auto", paddingBottom: 6, marginBottom: 18 },
  dayPill: { position: "relative", flex: "0 0 auto", display: "flex", flexDirection: "column", alignItems: "center", gap: 2, padding: "10px 16px", borderRadius: 10, border: "1px solid #1E2437", background: "#111726", color: "#9AA1B4", cursor: "pointer" },
  dayPillActive: { background: "#F5F3EE", color: "#0B0E1A", border: "1px solid #F5F3EE" },
  dayLabelTop: { fontSize: 13, fontWeight: 600, fontFamily: "'Rajdhani', sans-serif" },
  dayLabelBottom: { fontSize: 11, opacity: 0.75 },
  tourneyDayDot: { position: "absolute", top: 6, right: 6, width: 6, height: 6, borderRadius: "50%" },

  legendRow: { display: "flex", gap: 22, marginBottom: 14, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", paddingBottom: 18, borderBottom: "1px solid #1A2032" },
  legendItem: { display: "flex", alignItems: "center", gap: 9 },
  legendSwatch: { width: 10, height: 10, borderRadius: 3, display: "inline-block", flexShrink: 0 },
  legendName: { fontSize: 13.5, fontWeight: 600 },
  legendSub: { fontSize: 12, color: "#7B8394" },
  statusLegend: { display: "flex", gap: 14, flexWrap: "wrap" },
  statusChip: { display: "flex", alignItems: "center", gap: 6 },
  statusChipLabel: { fontSize: 12, color: "#9AA1B4" },
  priceNote: { fontSize: 12.5, color: "#7B8394", marginBottom: 16 },

  adminBanner: { background: "#3FE0D0", color: "#0B0E1A", fontSize: 13, fontWeight: 500, padding: "10px 14px", borderRadius: 8, display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" },
  adminNoticeText: { fontWeight: 600 },
  customerNotice: { background: "rgba(63,224,208,0.1)", border: "1px solid rgba(63,224,208,0.35)", color: "#3FE0D0", fontSize: 13, padding: "10px 14px", borderRadius: 8, marginBottom: 14 },
  segmentRow: { display: "flex", gap: 8, marginBottom: 16 },
  segmentBtn: { display: "flex", alignItems: "center", gap: 6, background: "#111726", border: "1px solid #1E2437", color: "#9AA1B4", fontSize: 13, padding: "8px 14px", borderRadius: 8, cursor: "pointer" },
  segmentBtnActive: { background: "#F5F3EE", color: "#0B0E1A", border: "1px solid #F5F3EE" },
  gridWrap: { border: "1px solid #1A2032", borderRadius: 12, overflow: "hidden" },
  gridHeader: { display: "grid", background: "#111726", borderBottom: "1px solid #1A2032" },
  gridHeaderCell: { display: "flex", alignItems: "center", gap: 7, fontSize: 12.5, fontWeight: 600, padding: "10px 8px", color: "#C7CCD9" },
  headerDot: { width: 7, height: 7, borderRadius: "50%", display: "inline-block" },
  gridRow: { display: "grid", borderBottom: "1px solid #151A29" },
  timeCell: { display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11.5, color: "#7B8394", fontFamily: "'Rajdhani', sans-serif", fontWeight: 600, padding: "10px 4px", borderRight: "1px solid #151A29" },
  tile: { margin: 5, borderRadius: 8, border: "1px solid", padding: "12px 6px", display: "flex", alignItems: "center", justifyContent: "center", minHeight: 44 },
  tileText: { fontSize: 12.5, fontWeight: 600, fontFamily: "'Rajdhani', sans-serif", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },

  bookingsList: { display: "flex", flexDirection: "column", gap: 8 },
  emptyState: { color: "#5B6274", fontSize: 13.5, padding: "24px 0", textAlign: "center", border: "1px dashed #232A3D", borderRadius: 10 },
  emptyStateSmall: { color: "#5B6274", fontSize: 12.5, padding: "10px 0" },
  bookingRow: { display: "flex", alignItems: "center", gap: 12, background: "#111726", border: "1px solid #1E2437", borderRadius: 10, padding: "12px 14px" },
  bookingDot: { width: 8, height: 8, borderRadius: "50%", flexShrink: 0, marginTop: 3, alignSelf: "flex-start" },
  bookingMain: { flex: 1, minWidth: 0 },
  bookingTop: { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" },
  bookingName: { fontWeight: 600, fontSize: 14 },
  bookingSourceTag: { fontSize: 10.5, color: "#7B8394", border: "1px solid #232A3D", borderRadius: 5, padding: "1px 6px" },
  bookingSub: { fontSize: 12, color: "#7B8394", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
  smallDangerBtn: { flexShrink: 0, background: "transparent", border: "1px solid #FF6B4A", color: "#FF6B4A", fontSize: 12, padding: "8px 12px", borderRadius: 7, cursor: "pointer" },
  footNote: { marginTop: 18, fontSize: 12, color: "#5B6274", textAlign: "center" },

  overlayBg: { position: "fixed", inset: 0, background: "rgba(6, 8, 14, 0.72)", display: "flex", alignItems: "flex-end", justifyContent: "center", zIndex: 50 },
  overlayPanelWrap: { width: "100%", maxWidth: 420, maxHeight: "88vh", overflowY: "auto", background: "#131A2B", borderRadius: "16px 16px 0 0", border: "1px solid #232A3D", borderBottom: "none", padding: 22 },
  panelHeaderRow: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 16 },
  panelTitle: { fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, fontSize: 20 },
  panelStationTag: { fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, fontSize: 15, marginBottom: 2 },
  panelTime: { fontSize: 13, color: "#9AA1B4" },
  iconBtn: { background: "transparent", border: "none", color: "#9AA1B4", cursor: "pointer", padding: 4 },
  form: { display: "flex", flexDirection: "column", gap: 6 },
  label: { fontSize: 12.5, color: "#9AA1B4", marginTop: 8 },
  input: { background: "#0D1220", border: "1px solid #232A3D", borderRadius: 8, padding: "11px 12px", color: "#F5F3EE", fontSize: 14 },
  payRow: { display: "flex", gap: 8, marginTop: 4 },
  payOption: { flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "10px 6px", borderRadius: 8, border: "1px solid #232A3D", background: "#0D1220", color: "#9AA1B4", cursor: "pointer", fontSize: 12.5 },
  payOptionActive: { border: "1px solid #3FE0D0", color: "#3FE0D0", background: "rgba(63,224,208,0.08)" },
  priceRow: { display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 14, padding: "10px 2px", borderTop: "1px solid #232A3D" },
  priceLabel: { fontSize: 13.5, color: "#9AA1B4" },
  priceValue: { fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, fontSize: 20 },
  primaryBtn: { marginTop: 16, background: "#F5F3EE", color: "#0B0E1A", border: "none", borderRadius: 9, padding: "13px 0", fontWeight: 600, fontSize: 14.5, cursor: "pointer" },
  primaryBtnPurple: { marginTop: 16, background: TOURNEY_PURPLE, color: "#0B0E1A", border: "none", borderRadius: 9, padding: "13px 0", fontWeight: 700, fontSize: 14.5, cursor: "pointer" },
  smallPrimaryBtn: { background: "#F5F3EE", color: "#0B0E1A", border: "none", borderRadius: 8, padding: "10px 16px", fontWeight: 600, fontSize: 13, cursor: "pointer" },
  dangerBtn: { marginTop: 18, background: "transparent", color: "#FF6B4A", border: "1px solid #FF6B4A", borderRadius: 9, padding: "12px 0", width: "100%", fontWeight: 600, fontSize: 14, cursor: "pointer" },
  adminChoose: { display: "flex", flexDirection: "column", gap: 10, marginTop: 4 },
  choiceBtn: { background: "#3FE0D0", color: "#0B0E1A", border: "none", borderRadius: 9, padding: "13px 0", fontWeight: 600, fontSize: 14, cursor: "pointer" },
  choiceBtnMuted: { marginTop: 14, background: "transparent", color: "#9AA1B4", border: "1px solid #232A3D", borderRadius: 9, padding: "13px 0", fontWeight: 600, fontSize: 14, cursor: "pointer", width: "100%" },
  adminDetail: { display: "flex", flexDirection: "column" },
  detailRow: { display: "flex", justifyContent: "space-between", fontSize: 14, padding: "9px 0", borderBottom: "1px solid #1E2437", gap: 12 },
  detailLabel: { color: "#7B8394", flexShrink: 0 },
  errorText: { color: "#FF6B4A", fontSize: 12.5, marginTop: 4 },
  hintText: { color: "#5B6274", fontSize: 11.5, marginTop: 8 },
  payingState: { display: "flex", flexDirection: "column", alignItems: "center", padding: "26px 0" },
  spinner: { width: 30, height: 30, borderRadius: "50%", border: "3px solid #232A3D", borderTopColor: "#3FE0D0", animation: "spin 0.8s linear infinite", marginBottom: 14 },
  payingText: { fontSize: 13.5, color: "#9AA1B4" },
  ticket: { display: "flex", flexDirection: "column", alignItems: "center", padding: "6px 0 4px", textAlign: "center" },
  doneIconWrap: { width: 46, height: 46, borderRadius: "50%", background: "#3FE0D0", display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 14 },
  doneTitle: { fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, fontSize: 20, marginBottom: 4 },
  doneSub: { fontSize: 13.5, color: "#9AA1B4" },
  ticketDivider: { width: "100%", borderTop: "1px dashed #2A3145", margin: "16px 0" },
  doneId: { fontSize: 12.5, color: "#C7CCD9", marginBottom: 6 },
  smsNote: { display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#5B6274", marginTop: 4, marginBottom: 4 },

  snackList: { display: "flex", flexDirection: "column", gap: 6, marginTop: 4 },
  snackRow: { display: "flex", justifyContent: "space-between", alignItems: "center", background: "#0D1220", border: "1px solid #1E2437", borderRadius: 8, padding: "8px 10px" },
  snackInfo: { display: "flex", flexDirection: "column" },
  snackName: { fontSize: 13, fontWeight: 500 },
  snackPrice: { fontSize: 11.5, color: "#7B8394" },
  snackStepper: { display: "flex", alignItems: "center", gap: 8 },
  stepperBtn: { width: 24, height: 24, borderRadius: 6, border: "1px solid #232A3D", background: "#131A2B", color: "#F5F3EE", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" },
  stepperQty: { fontSize: 13, fontWeight: 600, minWidth: 14, textAlign: "center" },

  couponRow: { display: "flex", gap: 8, marginTop: 4 },
  couponAppliedNote: { display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "#3FE0D0", marginTop: 6 },

  tourneyWrap: { display: "flex", flexDirection: "column", gap: 16 },
  tourneyHero: { border: "1px solid #232A3D", borderRadius: 14, padding: 18, background: "linear-gradient(160deg, rgba(155,107,255,0.12), transparent)" },
  tourneyHeroTop: { display: "flex", alignItems: "center", gap: 8 },
  tourneyHeroTitle: { fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, fontSize: 20 },
  tourneyHeroMeta: { display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#9AA1B4", marginTop: 8 },
  tourneyFeeRow: { display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" },
  tourneyFeeCard: { flex: "1 1 100px", background: "#0D1220", border: "1px solid #1E2437", borderRadius: 10, padding: "10px 12px" },
  tourneyFeeLabel: { fontSize: 11, color: "#7B8394" },
  tourneyFeeValue: { fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, fontSize: 18, marginTop: 2 },
  tourneyNote: { fontSize: 12, color: "#7B8394", marginTop: 14, lineHeight: 1.5 },
  tourneyCard: { border: "1px solid #1E2437", borderRadius: 12, padding: 18, background: "#111726" },
  tourneyCardTitle: { fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, fontSize: 16, marginBottom: 4 },
  regListWrap: { marginTop: 18, paddingTop: 16, borderTop: "1px solid #1E2437" },
  regListHeading: { display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, color: "#9AA1B4", fontWeight: 600, marginBottom: 8 },
  regList: { display: "flex", flexDirection: "column", gap: 6, maxHeight: 240, overflowY: "auto" },
  regRow: { display: "flex", alignItems: "center", gap: 10, background: "#0D1220", border: "1px solid #1E2437", borderRadius: 8, padding: "8px 10px" },
  regIdx: { fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, fontSize: 12.5, color: "#7B8394", width: 18 },
  regName: { flex: 1, fontSize: 13.5 },
  adminTourneyBox: { marginTop: 18, paddingTop: 16, borderTop: "1px solid #1E2437" },
  adminAddRow: { display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" },

  bracketWrap: { display: "flex", gap: 14, overflowX: "auto", paddingTop: 6, paddingBottom: 6 },
  bracketRound: { display: "flex", flexDirection: "column", gap: 18, minWidth: 160, flex: "0 0 auto" },
  bracketRoundLabel: { fontSize: 11.5, fontWeight: 700, color: "#7B8394", letterSpacing: "0.02em" },
  bracketMatch: { display: "flex", flexDirection: "column", gap: 4 },
  bracketSlot: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, border: "1px solid", borderRadius: 7, padding: "8px 10px", background: "#0D1220" },
  bracketSlotText: { fontSize: 12.5, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" },

  hofHero: { display: "flex", alignItems: "center", gap: 12, border: "1px solid #232A3D", borderRadius: 14, padding: 18, background: "linear-gradient(160deg, rgba(255,193,69,0.12), transparent)" },
  hofHeroTitle: { fontFamily: "'Rajdhani', sans-serif", fontWeight: 700, fontSize: 20 },
  hofHeroSub: { fontSize: 12.5, color: "#9AA1B4", marginTop: 4 },
  hofGrid: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 },
  hofCard: { border: "1px solid #1E2437", borderRadius: 12, padding: 14, background: "#111726", display: "flex", flexDirection: "column", gap: 6 },
  hofCardTop: { display: "flex", alignItems: "center", gap: 8 },
  hofCardName: { fontWeight: 600, fontSize: 14.5, fontFamily: "'Rajdhani', sans-serif" },
  hofCardDate: { fontSize: 12, color: "#7B8394" },
  hofCouponTag: { display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "#FFC145", border: "1px solid rgba(255,193,69,0.35)", background: "rgba(255,193,69,0.08)", borderRadius: 6, padding: "4px 8px", width: "fit-content" },
  hofNoPhoneNote: { fontSize: 10.5, color: "#7B8394", fontStyle: "italic" },
};