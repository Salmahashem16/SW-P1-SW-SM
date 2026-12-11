"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { api, ApiError } from "@/lib/api";
import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe } from "@stripe/stripe-js";

const stripeKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripePromise = stripeKey?.startsWith("pk_test_") ? loadStripe(stripeKey) : null;

function SecureCardForm({ paymentId, onFinished }: { paymentId: string; onFinished: () => Promise<void> }) {
  const stripe = useStripe();
  const elements = useElements();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!stripe || !elements || submitting) return;
    setSubmitting(true);
    setError("");
    setNotice("");
    try {
      const result = await stripe.confirmPayment({
        elements,
        confirmParams: { return_url: `${window.location.origin}/bookings?paymentId=${encodeURIComponent(paymentId)}` },
        redirect: "if_required",
      });
      if (result.error) {
        setError(result.error.message ?? "Payment failed. Try again while the hold remains valid.");
      } else {
        setNotice(`Stripe returned ${result.paymentIntent?.status ?? "a response"}. Awaiting server confirmation.`);
        await onFinished();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Payment could not be submitted.");
    } finally {
      setSubmitting(false);
    }
  };
  return <form onSubmit={submit} style={{ display: "grid", gap: 14, marginTop: 15 }}>
    <PaymentElement />
    {error && <p role="alert" style={{ color: "#a41e25" }}>{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <button style={{ background: "#174ea6", color: "white", border: 0, borderRadius: 9, padding: 13, cursor: "pointer" }} type="submit" disabled={!stripe || !elements || submitting}>
      {submitting ? "Processing…" : "Pay securely (Stripe test mode)"}
    </button>
    <small>Card details are entered securely into Stripe's hosted field. Booking confirmation comes only from the backend webhook.</small>
  </form>;
}


type Kind = "flight" | "hotel";
type AnyRecord = Record<string, unknown>;
type Booking = AnyRecord & { _id?: string; id?: string; status?: string; bookingReference?: string; currency?: string; totalAmount?: number; totalPrice?: number; holdExpiresAt?: string; expiresAt?: string; paymentId?: string };
type Passenger = { firstName: string; lastName: string; passengerType: "adult" | "child" | "infant"; dateOfBirth: string; documentNumber: string };
type RoomSelection = { roomId: string; adults: number; children: number[] };
const blankPassenger = (): Passenger => ({ firstName: "", lastName: "", passengerType: "adult", dateOfBirth: "", documentNumber: "" });
const asObject = (v: unknown): AnyRecord => v && typeof v === "object" && !Array.isArray(v) ? v as AnyRecord : {};
const str = (v: unknown) => typeof v === "string" ? v : "";
const bookingId = (b: Booking) => str(b._id ?? b.id);
const errorMessage = (e: unknown) => e instanceof ApiError ? e.messages.join(" · ") : e instanceof Error ? e.message : "Something went wrong";
const currencyFormat = (amount: unknown, currency: unknown) => typeof amount === "number" && Number.isFinite(amount) ? new Intl.NumberFormat("en-US", { style: "currency", currency: typeof currency === "string" && /^[A-Z]{3}$/.test(currency) ? currency : "USD" }).format(amount) : "—";
const inputStyle: React.CSSProperties = { width: "100%", padding: "10px 12px", border: "1px solid #cbd5e1", borderRadius: 9, background: "white", color: "#172033" };
const btnStyle: React.CSSProperties = { background: "#174ea6", color: "white", border: 0, borderRadius: 9, padding: "11px 15px", cursor: "pointer", fontWeight: 650 };
function Input({ label, value, onChange, type = "text", placeholder = "", min }: { label: string; value: string | number; onChange: (v: string) => void; type?: string; placeholder?: string; min?: number }) {
  return <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600 }}>{label}<input aria-label={label} style={inputStyle} value={value} onChange={e => onChange(e.target.value)} type={type} placeholder={placeholder} min={min} /></label>;
}
function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return <section style={{ padding: 22, borderRadius: 14, border: "1px solid #dce3ec", background: "white", marginBottom: 18 }}><h2 style={{ margin: "0 0 16px", fontSize: 20 }}>{title}</h2>{children}</section>;
}
function getItems(data: unknown): Booking[] {
  if (Array.isArray(data)) return data.map(x => asObject(x) as Booking);
  const o = asObject(data);
  const list = o.items ?? o.data ?? o.bookings;
  return Array.isArray(list) ? list.map(x => asObject(x) as Booking) : [];
}
function getPaymentId(o: AnyRecord): string { const payment = asObject(o.payment); return str(o.id ?? o._id ?? o.paymentId ?? payment.id ?? payment._id); }
function expiryMs(b: Booking): number | null { const v = b.holdExpiresAt ?? b.expiresAt ?? b.holdUntil ?? b.paymentDeadline; const n = typeof v === "string" ? new Date(v).getTime() : NaN; return Number.isFinite(n) ? n : null; }

export default function Member5BookingsPage() {
  const [tab, setTab] = useState<"mine" | "flight" | "hotel">("mine");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [flightBookings, setFlightBookings] = useState<Booking[]>([]);
  const [hotelBookings, setHotelBookings] = useState<Booking[]>([]);
  const [selected, setSelected] = useState<{ kind: Kind; booking: Booking } | null>(null);
  const [policies, setPolicies] = useState<unknown>(null);
  const [accepted, setAccepted] = useState(false);
  const [payment, setPayment] = useState<AnyRecord | null>(null);
  const [refund, setRefund] = useState<AnyRecord | null>(null);
  const [cancelPreview, setCancelPreview] = useState<unknown>(null);
  const [now, setNow] = useState(Date.now());
  const [outboundFlightId, setOutboundFlightId] = useState("");
  const [returnFlightId, setReturnFlightId] = useState("");
  const [cabinClass, setCabinClass] = useState("Economy");
  const [passengers, setPassengers] = useState<Passenger[]>([blankPassenger()]);
  const [hotelId, setHotelId] = useState("");
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [rooms, setRooms] = useState<RoomSelection[]>([{ roomId: "", adults: 1, children: [] }]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const flightId = q.get("flightId"); const hotel = q.get("hotelId");
    if (flightId) { setOutboundFlightId(flightId); setCabinClass(q.get("cabinClass") ?? "Economy"); setTab("flight"); }
    if (hotel) { setHotelId(hotel); setCheckIn(q.get("checkIn") ?? ""); setCheckOut(q.get("checkOut") ?? ""); const roomId = q.get("roomId"); if (roomId) setRooms([{ roomId, adults: 1, children: [] }]); setTab("hotel"); }
    const paymentIdFromReturn = q.get("paymentId");
    if (paymentIdFromReturn && /^[a-f\d]{24}$/i.test(paymentIdFromReturn)) {
      void api<AnyRecord>(`/payments/${paymentIdFromReturn}`).then(p => { setPayment(asObject(p)); setTab("mine"); }).catch(e => setError(errorMessage(e)));
    }
    const handle = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(handle);
  }, []);

  const run = useCallback(async (task: () => Promise<void>, success?: string) => {
    setBusy(true); setError(""); setMessage("");
    try { await task(); if (success) setMessage(success); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }, []);

  const refreshBookings = useCallback(async () => {
    const [f, h] = await Promise.all([api("/flight-bookings"), api("/hotel-bookings")]);
    setFlightBookings(getItems(f)); setHotelBookings(getItems(h));
  }, []);
  useEffect(() => { void run(refreshBookings); }, [refreshBookings, run]);
  const openBooking = async (kind: Kind, id: string) => {
    const response = await api<Booking>(`/${kind === "flight" ? "flight-bookings" : "hotel-bookings"}/${encodeURIComponent(id)}`);
    setSelected({ kind, booking: response }); setPolicies(null); setAccepted(false); setPayment(null); setRefund(null); setCancelPreview(null);
  };
  const createFlight = () => run(async () => {
    if (!outboundFlightId.trim()) throw new Error("Select a flight from the Flights page or enter its MongoDB ID.");
    const body: AnyRecord = { outboundFlightId: outboundFlightId.trim(), cabinClass, passengers };
    if (returnFlightId.trim()) body.returnFlightId = returnFlightId.trim();
    const created = await api<Booking>("/flight-bookings", { method: "POST", body });
    const id = bookingId(created);
    if (!id) throw new Error("Booking created, but no booking ID was returned. Check My Bookings.");
    await refreshBookings(); await openBooking("flight", id); setTab("mine");
  }, "Flight hold created. Complete the policies and payment before the hold expires.");
  const createHotel = () => run(async () => {
    if (!hotelId.trim() || !checkIn || !checkOut || rooms.some(r => !r.roomId.trim())) throw new Error("Enter hotel, valid dates, and room IDs before proceeding.");
    if (checkOut <= checkIn) throw new Error("Check-out must be after check-in.");
    const created = await api<Booking>("/hotel-bookings", { method: "POST", body: { hotelId: hotelId.trim(), checkIn, checkOut, rooms } });
    const id = bookingId(created);
    if (!id) throw new Error("Reservation created, but no booking ID was returned. Check My Bookings.");
    await refreshBookings(); await openBooking("hotel", id); setTab("mine");
  }, "Room hold created. Complete the policies and payment before the hold expires.");
  const reloadSelected = () => selected && run(async () => { await openBooking(selected.kind, bookingId(selected.booking)); await refreshBookings(); }, "Booking refreshed.");
  const select = (kind: Kind, id: string) => run(() => openBooking(kind, id));
  const getPolicies = () => selected && run(async () => {
    setPolicies(await api(`/bookings/${selected.kind}/${bookingId(selected.booking)}/policies`));
  });
  const acceptPolicies = () => selected && run(async () => {
    const id = bookingId(selected.booking);
    await api(`/bookings/${selected.kind}/${id}/accept-policies`, { method: "POST" });
    setAccepted(true);
  }, "Policies accepted.");
  const createPayment = () => selected && run(async () => {
    if (!accepted) throw new Error("Read and accept the policies first.");
    const result = asObject(await api("/payments", { method: "POST", body: { bookingType: selected.kind, bookingId: bookingId(selected.booking) } }));
    setPayment(result);
    // No fabricated success state: Stripe's verified backend/webhook owns payment confirmation.
  }, "Payment created. Use the payment provider flow and refresh the status; a successful booking is never assumed.");
  const checkPayment = (id: string) => run(async () => { setPayment(asObject(await api(`/payments/${encodeURIComponent(id)}`))); await refreshBookings(); if (selected) { const fresh = await api<Booking>(`/${selected.kind === "flight" ? "flight-bookings" : "hotel-bookings"}/${bookingId(selected.booking)}`); setSelected({ kind: selected.kind, booking: fresh }); } }, "Payment and booking status refreshed.");
  const retryPayment = (id: string) => run(async () => { setPayment(asObject(await api(`/payments/${encodeURIComponent(id)}/retry`, { method: "POST" }))); }, "Payment retry requested.");
  const checkRefund = (id: string) => run(async () => { setRefund(asObject(await api(`/refunds/${encodeURIComponent(id)}`))); }, "Refund status refreshed.");
  const preview = () => selected && run(async () => { setCancelPreview(await api(`/hotel-bookings/${bookingId(selected.booking)}/cancellation-preview`)); });
  const cancel = () => selected && run(async () => {
    if (!window.confirm("Cancel this booking? The backend's cancellation policy determines any refund.")) return;
    const { kind, booking } = selected;
    await api(`/${kind === "flight" ? "flight-bookings" : "hotel-bookings"}/${bookingId(booking)}/cancel`, { method: "POST" });
    await openBooking(kind, bookingId(booking)); await refreshBookings();
  }, "Cancellation request completed. Check booking and refund status.");
  const holdTime = useMemo(() => {
    if (!selected) return "";
    const expiry = expiryMs(selected.booking);
    if (!expiry) return "Hold expires according to the backend. Refresh booking details for the latest status.";
    const sec = Math.max(0, Math.floor((expiry - now) / 1000));
    return sec === 0 ? "Hold expired — check booking status" : `Hold time remaining: ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  }, [selected, now]);

  return <main style={{ maxWidth: 1080, margin: "0 auto", padding: "34px 18px 70px", color: "#182a45", fontFamily: "system-ui, sans-serif" }}>
    <header style={{ marginBottom: 28 }}><p style={{ color: "#4f6b96", fontWeight: 700, margin: 0 }}>MEMBER 5 · BOOKINGS & PAYMENTS</p><h1 style={{ fontSize: 34, margin: "6px 0" }}>Manage your trips</h1><p style={{ color: "#5d6b80" }}>Real booking, policies, payment status, cancellation and refunds using the team's API.</p></header>
    <nav style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 20 }}>
      {([ ["mine", "My bookings"], ["flight", "Book a flight"], ["hotel", "Book a hotel"] ] as const).map(([key, label]) => <button key={key} disabled={busy} onClick={() => setTab(key)} style={{ ...btnStyle, background: tab === key ? "#174ea6" : "#e7eef8", color: tab === key ? "white" : "#174ea6" }}>{label}</button>)}
      <Link href="/flights" style={{ padding: "11px" }}>Search flights</Link><Link href="/hotels" style={{ padding: "11px" }}>Search hotels</Link>
    </nav>
    {error && <div role="alert" style={{ background: "#fff1f1", border: "1px solid #efb1b1", padding: 13, borderRadius: 8, marginBottom: 14 }}>{error}</div>}
    {message && <div role="status" style={{ background: "#edf8ef", border: "1px solid #b4dabb", padding: 13, borderRadius: 8, marginBottom: 14 }}>{message}</div>}
    {tab === "flight" && <Card title="Create flight booking · 10-minute seat hold">
      <p style={{ color: "#64748b" }}>Use the flight ID from the team's flight results page. No dummy flights are created.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(230px,1fr))", gap: 12 }}>
        <Input label="Outbound flight ID" value={outboundFlightId} onChange={setOutboundFlightId} placeholder="MongoDB flight ID" />
        <Input label="Return flight ID (optional)" value={returnFlightId} onChange={setReturnFlightId}/>
        <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600 }}>Cabin class<select style={inputStyle} value={cabinClass} onChange={e => setCabinClass(e.target.value)}>{["Economy", "Premium Economy", "Business", "First"].map(x => <option key={x}>{x}</option>)}</select></label>
      </div>
      <h3>Passenger information</h3>
      {passengers.map((p, i) => <div key={i} style={{ border: "1px solid #e1e7f0", borderRadius: 10, padding: 14, marginBottom: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}><strong>Passenger {i + 1}</strong>{passengers.length > 1 && <button onClick={() => setPassengers(old => old.filter((_, j) => j !== i))}>Remove</button>}</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginTop: 12 }}>
          {(["firstName", "lastName", "dateOfBirth", "documentNumber"] as const).map(key => <Input key={key} label={{firstName:"First name",lastName:"Last name",dateOfBirth:"Date of birth",documentNumber:"Passport / ID number"}[key]} value={p[key]} type={key === "dateOfBirth" ? "date" : "text"} onChange={value => setPassengers(old => old.map((x,j) => j === i ? {...x, [key]: value} : x))}/>)}
          <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 600 }}>Passenger type<select style={inputStyle} value={p.passengerType} onChange={e => setPassengers(old => old.map((x,j) => j === i ? {...x, passengerType: e.target.value as Passenger["passengerType"]} : x))}><option value="adult">Adult</option><option value="child">Child</option><option value="infant">Infant</option></select></label>
        </div>
      </div>)}
      <button style={{ ...btnStyle, background: "#e7eef8", color: "#174ea6", marginRight: 8 }} onClick={() => setPassengers(old => [...old, blankPassenger()])}>Add passenger</button>
      <button style={btnStyle} disabled={busy} onClick={createFlight}>Hold seats & continue</button>
    </Card>}
    {tab === "hotel" && <Card title="Create hotel reservation · 10-minute room hold">
      <p style={{ color: "#64748b" }}>Select a hotel and available room from your team's hotel pages, then enter their IDs.</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 12 }}>
        <Input label="Hotel ID" value={hotelId} onChange={setHotelId}/><Input label="Check in" type="date" value={checkIn} onChange={setCheckIn}/><Input label="Check out" type="date" value={checkOut} onChange={setCheckOut}/>
      </div>
      <h3>Rooms and guests</h3>
      {rooms.map((r, i) => <div key={i} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, marginBottom: 12 }}>
        <Input label={`Room ${i + 1} ID`} value={r.roomId} onChange={v => setRooms(old => old.map((x,j) => j === i ? {...x, roomId:v} : x))}/>
        <Input label="Adults" type="number" min={0} value={r.adults} onChange={v => setRooms(old => old.map((x,j) => j === i ? {...x, adults: Number(v)} : x))}/>
        <Input label="Children ages (comma separated)" value={r.children.join(",")} onChange={v => setRooms(old => old.map((x,j) => j === i ? {...x, children: v.trim() ? v.split(",").map(s => Number(s.trim())) : []} : x))}/>
        {rooms.length > 1 && <button onClick={() => setRooms(old => old.filter((_,j) => j !== i))}>Remove room</button>}
      </div>)}
      <button style={{ ...btnStyle, background: "#e7eef8", color: "#174ea6", marginRight: 8 }} onClick={() => setRooms(old => [...old, {roomId:"",adults:1,children:[]}])}>Add room</button>
      <button style={btnStyle} disabled={busy} onClick={createHotel}>Hold rooms & continue</button>
    </Card>}
    {tab === "mine" && <><Card title="My bookings">
      <button style={btnStyle} disabled={busy} onClick={() => void run(refreshBookings, "Bookings refreshed.")}>Refresh bookings</button>
      {([ ["Flight", flightBookings, "flight"], ["Hotel", hotelBookings, "hotel"] ] as const).map(([label, data, kind]) => <div key={kind} style={{ marginTop: 20 }}><h3>{label} bookings ({data.length})</h3>
        {!data.length && <p style={{ color: "#64748b" }}>No {label.toLowerCase()} bookings found.</p>}
        {data.map((b,i) => <div key={bookingId(b) || i} style={{ borderTop: "1px solid #e5eaf1", padding: "13px 0", display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <div><strong>{str(b.bookingReference) || bookingId(b) || `${label} booking`}</strong><div style={{ color: "#65758b", fontSize: 13 }}>Status: {str(b.status) || "Unknown"} · {currencyFormat(b.totalAmount ?? b.totalPrice, b.currency)}</div></div>
          <button style={btnStyle} disabled={busy || !bookingId(b)} onClick={() => select(kind, bookingId(b))}>Details / checkout</button>
        </div>)}
      </div>)}
    </Card></>}
    {selected && <Card title={`${selected.kind === "flight" ? "Flight" : "Hotel"} booking · checkout & management`}>
      <p><strong>ID:</strong> {bookingId(selected.booking)} <br/><strong>Status:</strong> {str(selected.booking.status) || "Unknown"} <br/><strong>Amount:</strong> {currencyFormat(selected.booking.totalAmount ?? selected.booking.totalPrice, selected.booking.currency)}</p>
      <p style={{ fontWeight: 700, color: "#ad6519" }}>{holdTime}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
        <button style={btnStyle} disabled={busy} onClick={reloadSelected}>Refresh booking</button>
        <button style={btnStyle} disabled={busy} onClick={getPolicies}>Load policies</button>
        {selected.kind === "hotel" && <button style={btnStyle} disabled={busy} onClick={preview}>Cancellation preview</button>}
        <button style={{ ...btnStyle, background: "#9d3030" }} disabled={busy} onClick={cancel}>Cancel booking</button>
      </div>
      {policies !== null && <div style={{ padding: 14, background: "#f1f5fa", borderRadius: 8, marginBottom: 15 }}><h3>Booking policies</h3><pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 12 }}>{JSON.stringify(policies, null, 2)}</pre><label><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} /> I have read and agree to the policies</label><div style={{ marginTop: 10 }}><button style={btnStyle} disabled={busy || !accepted} onClick={acceptPolicies}>Accept policies on server</button></div></div>}
      {cancelPreview !== null && <div style={{ padding: 12, background: "#f6f7f9", borderRadius: 8, marginBottom: 14 }}><strong>Cancellation preview</strong><pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(cancelPreview, null, 2)}</pre></div>}
      <h3>Payment</h3><p style={{ color: "#64748b" }}>Payment is created on your team's backend. Do not treat a pending payment as confirmed; Stripe/webhooks must verify success.</p>
      <button style={btnStyle} disabled={busy || !accepted || (expiryMs(selected.booking) !== null && expiryMs(selected.booking)! <= now) || str(selected.booking.status) !== "pendingPayment"} onClick={createPayment}>Create payment</button>
      {payment && <div style={{ marginTop: 12, padding: 14, border: "1px solid #dce3ec", borderRadius: 9 }}><strong>Payment status:</strong> {str(payment.status) || "Pending"} · {currencyFormat(payment.amount, payment.currency)}{str(payment.bookingOutcome) && <p>Booking outcome: {str(payment.bookingOutcome)}</p>}
        {getPaymentId(payment) && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button style={btnStyle} disabled={busy} onClick={() => checkPayment(getPaymentId(payment))}>Refresh payment status</button><button style={btnStyle} disabled={busy || str(payment.status) === "succeeded" || str(payment.status) === "cancelled"} onClick={() => retryPayment(getPaymentId(payment))}>Retry payment</button></div>}
        {str(payment.clientSecret) && stripePromise && str(payment.status) !== "succeeded" && str(payment.status) !== "cancelled" && (
          <Elements key={str(payment.clientSecret)} stripe={stripePromise} options={{ clientSecret: str(payment.clientSecret) }}>
            <SecureCardForm paymentId={getPaymentId(payment)} onFinished={async () => { const updated = asObject(await api(`/payments/${getPaymentId(payment)}`)); setPayment(updated); await refreshBookings(); }} />
          </Elements>
        )}
        {!stripePromise && <p role="alert" style={{ color: "#9d3030" }}>Stripe checkout is not configured. Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_... in frontend/.env.local and restart Next.js.</p>}
        {!payment.clientSecret && str(payment.status) !== "succeeded" && <p>To enter a card, use Retry payment to obtain a new client secret (only when the backend allows retry).</p>}
        <p style={{ color: "#64748b", fontSize: 12 }}>Use Stripe test cards only. A successful client result does not confirm a booking until the backend webhook processes it.</p>
      </div>}
      <div style={{ marginTop: 20, display: "flex", alignItems: "end", gap: 8, flexWrap: "wrap" }}><div style={{ minWidth: 230, flex: 1 }}><Input label="Refund ID (from cancellation/payment response)" value={str(refund?.id ?? refund?._id ?? "")} onChange={v => setRefund({ id: v })}/></div><button style={btnStyle} disabled={busy || !str(refund?.id ?? refund?._id)} onClick={() => checkRefund(str(refund?.id ?? refund?._id))}>Check refund</button></div>
      {refund && <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", fontSize: 12 }}>{JSON.stringify(refund, null, 2)}</pre>}
    </Card>}
    <footer style={{ color: "#64748b", fontSize: 12, marginTop: 28 }}>Currency: amounts display in their backend-supplied currency. FX conversion requires a verified exchange-rate source and is not simulated here.</footer>
  </main>;
}
