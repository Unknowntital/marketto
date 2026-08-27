import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Store, ArrowRight, Check, Loader2, Landmark, Sparkles } from "lucide-react";
import api, { formatApiError } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Field, Btn, Note } from "@/components/Kit";
import ImageUpload from "@/components/ImageUpload";
import { useDocumentMeta } from "@/lib/useDocumentMeta";

const slugify = (s) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

const STEPS = ["Welcome", "Shop handle", "Profile photo", "Payments"];

function Progress({ step }) {
  return (
    <div className="mb-10 flex items-center gap-2" data-testid="onboarding-progress">
      {STEPS.map((label, i) => (
        <div key={label} className="flex flex-1 flex-col gap-2">
          <div
            className={`h-1.5 w-full transition-colors ${i <= step ? "bg-[#FF4F00]" : "bg-neutral-200"}`}
          />
          <span
            className={`text-[10px] font-bold uppercase tracking-widest ${
              i <= step ? "text-[#0A0A0A]" : "text-neutral-400"
            }`}
          >
            {label}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function Onboarding() {
  const { user, checkAuth } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [ready, setReady] = useState(false);

  const [handle, setHandle] = useState({ name: "", slug: "", bio: "" });
  const [slugDirty, setSlugDirty] = useState(false);
  const [handleErr, setHandleErr] = useState("");
  const [busy, setBusy] = useState(false);

  const [avatar, setAvatar] = useState(null);

  const [pay, setPay] = useState({
    legal_business_name: "", contact_name: "", phone: "",
    beneficiary_name: "", account_number: "", ifsc: "",
  });
  const [payErr, setPayErr] = useState("");
  const [payDone, setPayDone] = useState(false);

  useDocumentMeta({ title: "Set up your shop | Marketo", description: "Guided seller onboarding.", path: "/onboarding" });

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get("/stores/me");
        if (data) { navigate("/dashboard", { replace: true }); return; }
      } catch {}
      if (user?.name) setHandle((h) => ({ ...h, name: user.name, contact_name: user.name }));
      if (user?.avatar) setAvatar(user.avatar);
      setReady(true);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onName = (e) => {
    const name = e.target.value;
    setHandle((h) => ({ ...h, name, slug: slugDirty ? h.slug : slugify(name) }));
  };
  const onSlug = (e) => { setSlugDirty(true); setHandle((h) => ({ ...h, slug: slugify(e.target.value) })); };

  const createShop = async () => {
    setHandleErr("");
    if (!handle.name.trim()) { setHandleErr("Give your shop a name."); return; }
    if (!handle.slug) { setHandleErr("Pick a handle for your link."); return; }
    setBusy(true);
    try {
      await api.post("/stores", {
        name: handle.name, slug: handle.slug, bio: handle.bio, acceptanceWindowMinutes: 120,
      });
      setPay((p) => ({ ...p, legal_business_name: p.legal_business_name || handle.name }));
      setStep(2);
    } catch (e) {
      setHandleErr(formatApiError(e.response?.data?.detail));
    } finally { setBusy(false); }
  };

  const connectPay = async () => {
    setPayErr("");
    setBusy(true);
    try {
      await api.post("/seller/route/onboard", pay);
      setPayDone(true);
    } catch (e) {
      setPayErr(formatApiError(e.response?.data?.detail));
    } finally { setBusy(false); }
  };

  const finish = useCallback(async () => { await checkAuth(); navigate("/dashboard", { replace: true }); }, [checkAuth, navigate]);

  if (!ready) {
    return (
      <div className="mk flex min-h-screen items-center justify-center bg-[#FAFAFA]">
        <Loader2 className="h-6 w-6 animate-spin text-[#FF4F00]" />
      </div>
    );
  }

  const anim = {
    initial: { opacity: 0, y: 16 },
    animate: { opacity: 1, y: 0 },
    exit: { opacity: 0, y: -12 },
    transition: { duration: 0.4, ease: "easeOut" },
  };

  return (
    <div className="mk min-h-screen bg-[#FAFAFA] text-[#0A0A0A]" data-testid="onboarding-page">
      <header className="border-b-2 border-[#0A0A0A] bg-white">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-5 py-3.5">
          <span className="mk-head text-lg font-black tracking-tighter">MARKETO<span className="text-[#FF4F00]">.</span></span>
          {step > 0 && (
            <button
              onClick={finish}
              data-testid="onboarding-skip-all"
              className="text-xs font-bold uppercase tracking-wider text-neutral-500 underline transition-colors hover:text-[#FF4F00]"
            >
              Finish later
            </button>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-5 py-12 md:py-16">
        {step > 0 && <Progress step={step} />}

        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.div key="welcome" {...anim} className="text-center" data-testid="onboarding-welcome">
              <motion.div
                initial={{ scale: 0.6, rotate: -8, opacity: 0 }}
                animate={{ scale: 1, rotate: 0, opacity: 1 }}
                transition={{ type: "spring", stiffness: 200, damping: 14 }}
                className="mx-auto flex h-20 w-20 items-center justify-center border-2 border-[#0A0A0A] bg-[#FF4F00] shadow-[6px_6px_0px_0px_rgba(10,10,10,1)]"
              >
                <Store className="h-9 w-9 text-white" />
              </motion.div>
              <motion.h1
                initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15, duration: 0.4 }}
                className="mk-head mt-8 text-4xl font-black leading-[0.95] tracking-tighter sm:text-6xl"
              >
                Welcome to<br />Marketo<span className="text-[#FF4F00]">.</span>
              </motion.h1>
              <motion.p
                initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3, duration: 0.4 }}
                className="mx-auto mt-6 max-w-md text-base leading-relaxed text-[#525252]"
              >
                Let's set up your shop in four quick steps. Claim your link, add a face to your store, and start taking orders — you keep <b className="text-[#0A0A0A]">100%</b> of every sale.
              </motion.p>
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45, duration: 0.4 }} className="mt-10">
                <Btn variant="primary" data-testid="onboarding-start-btn" onClick={() => setStep(1)}>
                  Let's go <ArrowRight className="h-4 w-4" />
                </Btn>
              </motion.div>
            </motion.div>
          )}

          {step === 1 && (
            <motion.div key="handle" {...anim} data-testid="onboarding-handle">
              <h1 className="mk-head text-3xl font-black tracking-tighter sm:text-4xl">Claim your handle</h1>
              <p className="mt-3 text-sm leading-relaxed text-[#525252]">This becomes your shareable link. Choose carefully — buyers will remember it.</p>
              <div className="mt-8 space-y-5">
                <Field label="Shop name" data-testid="onboarding-shop-name" placeholder="Aisha's Ceramics" value={handle.name} onChange={onName} />
                <div>
                  <Field label="Handle" data-testid="onboarding-shop-slug" placeholder="aishas-ceramics" value={handle.slug} onChange={onSlug} />
                  <p className="mt-2 text-sm font-medium text-[#525252]" data-testid="onboarding-slug-preview">
                    marketo.com/<span className="font-bold text-[#0A0A0A]">{handle.slug || "your-handle"}</span>
                  </p>
                </div>
                <label className="block">
                  <span className="text-xs font-bold uppercase tracking-widest text-[#525252]">Short bio (optional)</span>
                  <textarea
                    data-testid="onboarding-shop-bio"
                    rows={3}
                    placeholder="Tell buyers what you make and how you ship."
                    value={handle.bio}
                    onChange={(e) => setHandle((h) => ({ ...h, bio: e.target.value }))}
                    className="mt-1.5 w-full resize-none border-2 border-[#0A0A0A] bg-white px-3 py-2.5 text-sm outline-none transition-colors placeholder:text-neutral-400 focus:border-[#FF4F00]"
                  />
                </label>
              </div>
              {handleErr && <div className="mt-5"><Note tone="error" data-testid="onboarding-handle-error">{handleErr}</Note></div>}
              <div className="mt-8">
                <Btn variant="primary" data-testid="onboarding-handle-next" onClick={createShop} disabled={busy}>
                  {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Claiming…</> : <>Claim & continue <ArrowRight className="h-4 w-4" /></>}
                </Btn>
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.div key="photo" {...anim} data-testid="onboarding-photo">
              <h1 className="mk-head text-3xl font-black tracking-tighter sm:text-4xl">Add a profile photo</h1>
              <p className="mt-3 text-sm leading-relaxed text-[#525252]">A face or logo builds trust. Shoppers buy from shops that feel real.</p>
              <div className="mt-8 border-2 border-[#0A0A0A] bg-white p-6 shadow-[6px_6px_0px_0px_rgba(10,10,10,1)]">
                <ImageUpload value={avatar} onChange={setAvatar} kind="avatar" shape="round" label="Upload photo" testId="onboarding-avatar" />
              </div>
              <div className="mt-8 flex items-center gap-3">
                <Btn variant="primary" data-testid="onboarding-photo-next" onClick={() => setStep(3)}>
                  Continue <ArrowRight className="h-4 w-4" />
                </Btn>
                {!avatar && (
                  <button onClick={() => setStep(3)} data-testid="onboarding-photo-skip" className="text-xs font-bold uppercase tracking-wider text-neutral-500 underline transition-colors hover:text-[#FF4F00]">
                    Skip for now
                  </button>
                )}
              </div>
            </motion.div>
          )}

          {step === 3 && (
            <motion.div key="pay" {...anim} data-testid="onboarding-payments">
              <div className="flex items-center gap-3">
                <Landmark className="h-6 w-6 text-[#FF4F00]" />
                <h1 className="mk-head text-3xl font-black tracking-tighter sm:text-4xl">Get paid</h1>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-[#525252]">
                Marketo is a Razorpay Partner. We onboard you as a linked account so payouts settle straight to <b className="text-[#0A0A0A]">your own bank</b> — no per-shop website verification needed. You can also do this later from your dashboard.
              </p>

              {payDone ? (
                <div className="mt-8" data-testid="onboarding-pay-success">
                  <Note tone="success">
                    <span className="inline-flex items-center gap-2"><Check className="h-4 w-4" /> Payments connected. Payouts will settle to your bank once verification completes.</span>
                  </Note>
                  <div className="mt-8">
                    <Btn variant="primary" data-testid="onboarding-finish-btn" onClick={finish}>
                      <Sparkles className="h-4 w-4" /> Go to my dashboard
                    </Btn>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mt-8 grid gap-5 sm:grid-cols-2">
                    <Field label="Legal / business name" data-testid="onboarding-pay-legal" placeholder="Aisha Ceramics" value={pay.legal_business_name} onChange={(e) => setPay({ ...pay, legal_business_name: e.target.value })} />
                    <Field label="Contact name" data-testid="onboarding-pay-contact" placeholder="Aisha Khan" value={pay.contact_name} onChange={(e) => setPay({ ...pay, contact_name: e.target.value })} />
                    <Field label="Phone" data-testid="onboarding-pay-phone" placeholder="9876543210" value={pay.phone} onChange={(e) => setPay({ ...pay, phone: e.target.value })} />
                    <Field label="Beneficiary name" data-testid="onboarding-pay-beneficiary" placeholder="Name on bank account" value={pay.beneficiary_name} onChange={(e) => setPay({ ...pay, beneficiary_name: e.target.value })} />
                    <Field label="Bank account number" data-testid="onboarding-pay-account" placeholder="Account number" value={pay.account_number} onChange={(e) => setPay({ ...pay, account_number: e.target.value })} />
                    <Field label="IFSC" data-testid="onboarding-pay-ifsc" placeholder="HDFC0001234" value={pay.ifsc} onChange={(e) => setPay({ ...pay, ifsc: e.target.value })} />
                  </div>
                  {payErr && <div className="mt-5"><Note tone="error" data-testid="onboarding-pay-error">{payErr}</Note></div>}
                  <div className="mt-8 flex items-center gap-3">
                    <Btn variant="primary" data-testid="onboarding-pay-connect" onClick={connectPay} disabled={busy}>
                      {busy ? <><Loader2 className="h-4 w-4 animate-spin" /> Connecting…</> : <>Connect payouts</>}
                    </Btn>
                    <button onClick={finish} data-testid="onboarding-pay-skip" className="text-xs font-bold uppercase tracking-wider text-neutral-500 underline transition-colors hover:text-[#FF4F00]">
                      Skip — add later
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
