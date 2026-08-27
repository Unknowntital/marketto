import { useEffect, useState, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ExternalLink, LogOut, Plus, Trash2, ShieldCheck, ShieldOff } from "lucide-react";
import api, { formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Panel, Field, Btn, StatusPill, Note } from "@/components/Kit";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

function StoreSection({ store, onChange }) {
  const [form, setForm] = useState({ name: "", slug: "", acceptanceWindowMinutes: 120 });
  const [err, setErr] = useState("");
  const upd = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const create = async () => {
    setErr("");
    try {
      await api.post("/stores", { ...form, acceptanceWindowMinutes: Number(form.acceptanceWindowMinutes) });
      onChange();
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  };
  const save = async () => {
    setErr("");
    try {
      await api.put("/stores/me", { name: store.name, acceptanceWindowMinutes: Number(store.acceptanceWindowMinutes) });
      onChange();
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  };

  if (!store) {
    return (
      <Panel title="Create your store" testId="store-panel">
        <p className="mb-4 text-sm text-[#525252]">Pick a handle — it becomes your public shop link.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Store name" data-testid="store-name" placeholder="Demo Store" value={form.name} onChange={upd("name")} />
          <Field label="Handle" data-testid="store-slug" placeholder="demo-store" value={form.slug} onChange={upd("slug")} />
          <Field
            label="Acceptance window (min)"
            data-testid="store-window"
            type="number"
            value={form.acceptanceWindowMinutes}
            onChange={upd("acceptanceWindowMinutes")}
          />
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Btn variant="primary" data-testid="store-create-btn" onClick={create}>Create store</Btn>
        </div>
        {err && <div className="mt-4"><Note tone="error">{err}</Note></div>}
      </Panel>
    );
  }

  return (
    <Panel
      title="Store settings"
      testId="store-panel"
      action={
        <Link
          to={`/${store.slug}`}
          data-testid="store-shop-link"
          className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0A0A0A] transition-colors hover:text-[#FF4F00]"
        >
          /{store.slug} <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      }
    >
      <div className="mb-5 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-[#525252]">Razorpay:</span>
        <b
          data-testid="store-razorpay-status"
          className={`inline-flex items-center gap-1.5 border border-[#0A0A0A] px-2 py-0.5 text-xs font-bold uppercase tracking-wider ${
            store.razorpayConnected ? "bg-[#E6F6EC] text-[#0B5227]" : "bg-[#FFE9E0] text-[#8A2200]"
          }`}
        >
          {store.razorpayConnected ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}
          {store.razorpayConnected ? "connected" : "not connected"}
        </b>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Store name"
          data-testid="store-name-edit"
          value={store.name}
          onChange={(e) => onChange({ ...store, name: e.target.value }, true)}
        />
        <Field
          label="Acceptance window (min)"
          data-testid="store-window-edit"
          type="number"
          value={store.acceptanceWindowMinutes}
          onChange={(e) => onChange({ ...store, acceptanceWindowMinutes: e.target.value }, true)}
        />
      </div>
      <div className="mt-5">
        <Btn variant="dark" data-testid="store-save-btn" onClick={save}>Save changes</Btn>
      </div>
      {err && <div className="mt-4"><Note tone="error">{err}</Note></div>}
    </Panel>
  );
}

function RazorpaySection({ onChange }) {
  const [rp, setRp] = useState(null);
  const [form, setForm] = useState({ key_id: "", key_secret: "", webhook_secret: "" });
  const [msg, setMsg] = useState("");
  const upd = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const load = useCallback(async () => {
    const { data } = await api.get("/seller/razorpay");
    setRp(data);
  }, []);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setMsg("");
    try {
      await api.post("/seller/razorpay", form);
      setMsg("Saved securely (secret encrypted).");
      setForm({ key_id: "", key_secret: "", webhook_secret: "" });
      load(); onChange();
    } catch (e) { setMsg(formatApiError(e.response?.data?.detail)); }
  };
  const disconnect = async () => { await api.delete("/seller/razorpay"); load(); onChange(); };

  return (
    <Panel
      title="Payment gateway"
      testId="razorpay-panel"
      action={
        <span
          data-testid="rp-status"
          className={`border border-[#0A0A0A] px-2 py-0.5 text-xs font-bold uppercase tracking-wider ${
            rp?.connected ? "bg-[#E6F6EC] text-[#0B5227]" : "bg-neutral-100 text-neutral-700"
          }`}
        >
          {rp?.connected ? `Connected ••••${rp.key_id_last4}` : "Not connected"}
        </span>
      }
    >
      <p className="mb-4 text-sm text-[#525252]">
        Buyers pay into your own Razorpay account. Your secret key is encrypted at rest and never shown again.
      </p>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Key ID" data-testid="rp-key-id" placeholder="rzp_test_xxx" value={form.key_id} onChange={upd("key_id")} />
        <Field label="Key secret" data-testid="rp-key-secret" placeholder="••••••••" value={form.key_secret} onChange={upd("key_secret")} />
        <Field label="Webhook secret (optional)" data-testid="rp-webhook-secret" placeholder="optional" value={form.webhook_secret} onChange={upd("webhook_secret")} />
      </div>
      <div className="mt-5 flex flex-wrap gap-3">
        <Btn variant="primary" data-testid="rp-save-btn" onClick={save}>Connect</Btn>
        {rp?.connected && <Btn variant="danger" data-testid="rp-disconnect-btn" onClick={disconnect}>Disconnect</Btn>}
      </div>
      {msg && <div className="mt-4"><Note tone={msg.toLowerCase().includes("saved") ? "success" : "error"}>{msg}</Note></div>}
    </Panel>
  );
}

function ProductsSection({ hasStore }) {
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState({ title: "", description: "", price: "", stock: "" });
  const [groups, setGroups] = useState([]);
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    const { data } = await api.get("/products");
    setProducts(data);
  }, []);
  useEffect(() => { load(); }, [load]);

  const upd = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const addGroup = () => setGroups([...groups, { name: "", optionsText: "" }]);
  const updGroup = (i, k) => (e) => {
    const g = [...groups]; g[i][k] = e.target.value; setGroups(g);
  };

  const parseGroups = () =>
    groups.filter((g) => g.name).map((g) => ({
      name: g.name,
      options: g.optionsText.split(",").map((line) => {
        const [label, priceDelta, stock] = line.split("|").map((x) => x.trim());
        return { label, priceDelta: Number(priceDelta || 0), stock: stock ? Number(stock) : null };
      }).filter((o) => o.label),
    }));

  const create = async () => {
    setErr("");
    try {
      await api.post("/products", {
        title: form.title, description: form.description,
        price: Number(form.price), stock: form.stock ? Number(form.stock) : null,
        optionGroups: parseGroups(), active: true,
      });
      setForm({ title: "", description: "", price: "", stock: "" });
      setGroups([]);
      load();
    } catch (e) { setErr(formatApiError(e.response?.data?.detail)); }
  };
  const del = async (id) => { await api.delete(`/products/${id}`); load(); };

  if (!hasStore) {
    return (
      <Panel title="Products" testId="products-panel">
        <p className="text-sm text-[#525252]">Create a store first.</p>
      </Panel>
    );
  }

  return (
    <Panel
      title="Products"
      testId="products-panel"
      action={<span className="text-xs font-bold uppercase tracking-widest text-[#525252]">{products.length} listed</span>}
    >
      <div className="border-2 border-dashed border-neutral-300 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Title" data-testid="product-title" placeholder="Cotton T-Shirt" value={form.title} onChange={upd("title")} />
          <Field label="Price (₹)" data-testid="product-price" type="number" placeholder="600" value={form.price} onChange={upd("price")} />
          <Field label="Stock (optional)" data-testid="product-stock" type="number" placeholder="10" value={form.stock} onChange={upd("stock")} />
          <Field label="Description" data-testid="product-desc" placeholder="Short description" value={form.description} onChange={upd("description")} />
        </div>

        <div className="mt-4">
          <Btn data-testid="add-group-btn" onClick={addGroup}>
            <Plus className="h-4 w-4" /> Option group
          </Btn>
          {groups.map((g, i) => (
            <div key={i} className="mt-3 grid gap-3 sm:grid-cols-3">
              <Field
                label={`Group ${i + 1} name`}
                data-testid={`group-name-${i}`}
                placeholder="Size"
                value={g.name}
                onChange={updGroup(i, "name")}
              />
              <div className="sm:col-span-2">
                <Field
                  label="Options — label|priceDelta|stock, comma separated"
                  data-testid={`group-options-${i}`}
                  placeholder="S|0|10, L|50|8"
                  value={g.optionsText}
                  onChange={updGroup(i, "optionsText")}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5">
          <Btn variant="primary" data-testid="product-create-btn" onClick={create}>Add product</Btn>
        </div>
        {err && <div className="mt-4"><Note tone="error">{err}</Note></div>}
      </div>

      <div className="mt-6 overflow-x-auto">
        <table data-testid="products-table" className="w-full min-w-[520px] border-collapse text-sm">
          <thead>
            <tr className="border-b-2 border-[#0A0A0A] text-left text-xs font-bold uppercase tracking-widest text-[#525252]">
              <th className="py-2 pr-3">Title</th>
              <th className="py-2 pr-3">Price</th>
              <th className="py-2 pr-3">Options</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.product_id} data-testid={`product-row-${p.product_id}`} className="border-b border-[#E5E5E5]">
                <td className="py-3 pr-3 font-medium">{p.title}</td>
                <td className="py-3 pr-3">₹{p.price}</td>
                <td className="py-3 pr-3 text-[#525252]">{(p.optionGroups || []).map((g) => g.name).join(", ") || "—"}</td>
                <td className="py-3 text-right">
                  <button
                    data-testid={`product-del-${p.product_id}`}
                    onClick={() => del(p.product_id)}
                    aria-label={`Delete ${p.title}`}
                    className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#8A2200] transition-colors hover:text-[#FF4F00]"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {products.length === 0 && <p className="pt-4 text-sm text-[#525252]">No products yet.</p>}
      </div>
    </Panel>
  );
}

const STATUSES = ["placed", "paid", "shipped", "delivered_pending_otp", "delivered_confirmed", "completed", "disputed"];

function OrdersSection() {
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState("");
  const load = useCallback(async () => {
    const { data } = await api.get("/orders", { params: filter ? { status: filter } : {} });
    setOrders(data);
  }, [filter]);
  useEffect(() => { load(); }, [load]);

  return (
    <Panel
      title="Orders"
      testId="orders-panel"
      action={
        <select
          data-testid="orders-filter"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="border-2 border-[#0A0A0A] bg-white px-3 py-1.5 text-sm font-medium outline-none focus:border-[#FF4F00]"
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{s.replace(/_/g, " ")}</option>
          ))}
        </select>
      }
    >
      <div className="overflow-x-auto">
        <table data-testid="orders-table" className="w-full min-w-[620px] border-collapse text-sm">
          <thead>
            <tr className="border-b-2 border-[#0A0A0A] text-left text-xs font-bold uppercase tracking-widest text-[#525252]">
              <th className="py-2 pr-3">Order</th>
              <th className="py-2 pr-3">Buyer</th>
              <th className="py-2 pr-3">Amount</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2" />
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.order_id} data-testid={`order-row-${o.order_id}`} className="border-b border-[#E5E5E5]">
                <td className="py-3 pr-3 font-mono text-xs">{o.order_id}</td>
                <td className="py-3 pr-3">{o.buyerName}</td>
                <td className="py-3 pr-3 font-bold">₹{o.amount}</td>
                <td className="py-3 pr-3">
                  <StatusPill status={o.status} data-testid={`order-status-${o.order_id}`} />
                </td>
                <td className="py-3 text-right">
                  <Link
                    to={`/orders/${o.order_id}`}
                    data-testid={`order-open-${o.order_id}`}
                    className="text-xs font-bold uppercase tracking-wider transition-colors hover:text-[#FF4F00]"
                  >
                    Open →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {orders.length === 0 && <p data-testid="orders-empty" className="pt-4 text-sm text-[#525252]">No orders yet.</p>}
    </Panel>
  );
}

function SubscriptionSection({ user, onChange }) {
  const [sub, setSub] = useState(null);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const { data } = await api.get("/subscription");
    setSub(data);
  }, []);
  useEffect(() => { load(); }, [load]);

  const loadScript = () =>
    new Promise((res) => {
      if (window.Razorpay) return res(true);
      const s = document.createElement("script");
      s.src = "https://checkout.razorpay.com/v1/checkout.js";
      s.onload = () => res(true);
      s.onerror = () => res(false);
      document.body.appendChild(s);
    });

  const subscribe = async (interval) => {
    setMsg("");
    try {
      const { data } = await api.post("/subscription/create", { interval });
      const ok = await loadScript();
      if (!ok) { setMsg("Could not load Razorpay checkout."); return; }
      const base = { key: data.keyId, name: "Marketo", description: `${data.tier} (${interval})`,
        prefill: { email: user.email, name: user.name } };
      let options;
      if (data.mode === "subscription") {
        options = { ...base, subscription_id: data.subscriptionId,
          handler: () => { setMsg("Subscription authorized — activating shortly."); setTimeout(() => { load(); onChange(); }, 3000); } };
      } else {
        options = { ...base, order_id: data.orderId, amount: data.amount * 100, currency: data.currency,
          handler: async (res) => {
            try {
              await api.post("/subscription/verify-payment", {
                razorpay_order_id: res.razorpay_order_id,
                razorpay_payment_id: res.razorpay_payment_id,
                razorpay_signature: res.razorpay_signature,
              });
              setMsg(`${data.tier} is now active!`);
              load(); onChange();
            } catch (e) { setMsg(formatApiError(e.response?.data?.detail)); }
          } };
      }
      const rz = new window.Razorpay(options);
      rz.open();
    } catch (e) { setMsg(formatApiError(e.response?.data?.detail)); }
  };

  const simulate = async (status) => {
    await api.post("/subscription/simulate", { status });
    setMsg(`(test) subscription set to ${status}`);
    load(); onChange();
  };

  const active = (sub?.subscriptionStatus || user.subscriptionStatus) === "active";

  return (
    <Panel
      title="Subscription"
      testId="subscription-panel"
      action={
        <span
          data-testid="sub-status"
          className={`border border-[#0A0A0A] px-2 py-0.5 text-xs font-bold uppercase tracking-wider ${
            active ? "bg-[#0A0A0A] text-white" : "bg-neutral-100 text-neutral-700"
          }`}
        >
          {sub?.subscriptionStatus || user.subscriptionStatus}
        </span>
      }
    >
      <p className="text-sm text-[#525252]">
        <b className="text-[#0A0A0A]">{sub?.premiumTier}</b> removes ads from your shop — ₹{sub?.plans?.monthly}/month or ₹
        {sub?.plans?.yearly}/year. Free tier: <b className="text-[#0A0A0A]">{sub?.freeTier}</b>.
      </p>

      {sub?.billingConfigured ? (
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="border-2 border-[#0A0A0A] p-5">
            <p className="mk-head text-2xl font-black tracking-tighter">₹{sub?.plans?.monthly}<span className="ml-1 text-sm font-medium tracking-normal text-[#525252]">/month</span></p>
            <p className="mt-1 text-sm text-[#525252]">Ad-free, cancel anytime</p>
            <div className="mt-4">
              <Btn variant="ghost" data-testid="sub-monthly-btn" onClick={() => subscribe("monthly")}>Go monthly</Btn>
            </div>
          </div>
          <div className="border-2 border-[#0A0A0A] bg-[#0A0A0A] p-5 text-white">
            <p className="mk-head text-2xl font-black tracking-tighter">₹{sub?.plans?.yearly}<span className="ml-1 text-sm font-medium tracking-normal text-neutral-400">/year</span></p>
            <p className="mt-1 text-sm text-neutral-300">Best value — ad-free all year</p>
            <div className="mt-4">
              <Btn variant="primary" data-testid="sub-yearly-btn" onClick={() => subscribe("yearly")}>Go yearly</Btn>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <Note data-testid="billing-not-configured">Live billing not configured yet (platform Razorpay keys pending).</Note>
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-[#E5E5E5] pt-4">
        <span className="text-xs font-bold uppercase tracking-widest text-neutral-400">Testing helpers</span>
        <button
          data-testid="sub-activate-btn"
          onClick={() => simulate("active")}
          className="text-xs font-bold uppercase tracking-wider text-neutral-500 underline transition-colors hover:text-[#FF4F00]"
        >
          simulate active
        </button>
        <button
          data-testid="sub-cancel-btn"
          onClick={() => simulate("inactive")}
          className="text-xs font-bold uppercase tracking-wider text-neutral-500 underline transition-colors hover:text-[#FF4F00]"
        >
          simulate inactive
        </button>
      </div>
      {msg && <div className="mt-4"><Note tone="success">{msg}</Note></div>}
    </Panel>
  );
}

export default function Dashboard() {
  const { user, logout, checkAuth } = useAuth();
  const [store, setStore] = useState(null);
  const navigate = useNavigate();

  useDocumentMeta({
    title: "Seller Dashboard | Marketo",
    description: "Manage your Marketo shop, products, orders and payouts.",
    path: "/dashboard",
  });

  const loadStore = useCallback(async (updated, localOnly) => {
    if (localOnly) { setStore(updated); return; }
    const { data } = await api.get("/stores/me");
    setStore(data);
  }, []);
  useEffect(() => { loadStore(); }, [loadStore]);

  if (!user) return null;

  return (
    <div className="mk min-h-screen bg-[#FAFAFA] text-[#0A0A0A]" data-testid="dashboard">
      <header className="sticky top-0 z-50 border-b-2 border-[#0A0A0A] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3.5 md:px-8">
          <Link to="/" className="mk-head text-lg font-black tracking-tighter" data-testid="dashboard-brand-logo">
            MARKETO<span className="text-[#FF4F00]">.</span>
          </Link>
          <div className="flex items-center gap-3">
            <span data-testid="dashboard-user" className="hidden text-sm text-[#525252] sm:inline">{user.email}</span>
            <Btn
              variant="ghost"
              data-testid="logout-btn"
              onClick={async () => { await logout(); navigate("/login"); }}
            >
              <LogOut className="h-4 w-4" /> Logout
            </Btn>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-10 md:px-8 md:py-14">
        <h1 className="mk-head text-3xl font-black tracking-tighter sm:text-4xl">Seller dashboard</h1>
        <p className="mt-3 text-sm text-[#525252] sm:hidden">{user.email}</p>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-[#525252]">
          Your shop, products, orders and payout settings in one place.
        </p>

        <div className="mt-10 space-y-8">
          <StoreSection store={store} onChange={loadStore} />
          <RazorpaySection onChange={loadStore} />
          <ProductsSection hasStore={!!store} />
          <OrdersSection />
          <SubscriptionSection user={user} onChange={checkAuth} />
        </div>
      </main>
    </div>
  );
}
