from dotenv import load_dotenv
from pathlib import Path
import os

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

import re
import uuid
import logging
import hashlib
import hmac
from datetime import datetime, timezone, timedelta
from typing import List, Optional, Dict

import httpx
import razorpay
from fastapi import FastAPI, APIRouter, Request, Response, HTTPException, Depends, Query
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, EmailStr, Field

import security
import email_service

# ---------- DB ----------
client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]

FRONTEND_URL = os.environ.get("FRONTEND_URL", "http://localhost:3000")
PREMIUM_TIER = "Marketo Pro"
FREE_TIER = "Community"
DEFAULT_WINDOW_MIN = 120
OTP_EXPIRY_MIN = 4320  # 3 days
OTP_MAX_ATTEMPTS = 5

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("marketo")

app = FastAPI()
api = APIRouter(prefix="/api")


def now():
    return datetime.now(timezone.utc)


def iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).isoformat()


def parse_dt(v):
    if v is None:
        return None
    if isinstance(v, datetime):
        return v if v.tzinfo else v.replace(tzinfo=timezone.utc)
    dt = datetime.fromisoformat(v)
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def new_id(prefix):
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


# ======================= Models =======================
class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=6)
    name: str


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class ForgotIn(BaseModel):
    email: EmailStr


class ResetIn(BaseModel):
    token: str
    password: str = Field(min_length=6)


class GoogleSessionIn(BaseModel):
    session_id: str


class StoreIn(BaseModel):
    name: str
    slug: str
    acceptanceWindowMinutes: int = DEFAULT_WINDOW_MIN


class StoreUpdateIn(BaseModel):
    name: Optional[str] = None
    acceptanceWindowMinutes: Optional[int] = None


class RazorpayIn(BaseModel):
    key_id: str
    key_secret: str
    webhook_secret: Optional[str] = None


class OptionIn(BaseModel):
    label: str
    priceDelta: float = 0
    stock: Optional[int] = None


class OptionGroupIn(BaseModel):
    name: str
    options: List[OptionIn]


class ProductIn(BaseModel):
    title: str
    description: str = ""
    price: float
    stock: Optional[int] = None
    optionGroups: List[OptionGroupIn] = []
    active: bool = True
    image: Optional[str] = None


class OrderItemIn(BaseModel):
    productId: str
    quantity: int = 1
    optionSelections: Dict[str, str] = {}


class OrderIn(BaseModel):
    storeSlug: str
    buyerName: str
    buyerEmail: EmailStr
    items: List[OrderItemIn]
    acceptanceWindowMinutes: Optional[int] = None


class OtpIn(BaseModel):
    otp: str


class DisputeIn(BaseModel):
    reason: str


class SubSimIn(BaseModel):
    status: str  # active | inactive


# ======================= Auth helpers =======================
def set_jwt_cookies(resp: Response, user_id: str, email: str):
    resp.set_cookie("access_token", security.create_access_token(user_id, email),
                    httponly=True, secure=True, samesite="none", max_age=3600, path="/")
    resp.set_cookie("refresh_token", security.create_refresh_token(user_id),
                    httponly=True, secure=True, samesite="none", max_age=604800, path="/")


def public_user(u: dict) -> dict:
    return {
        "user_id": u["user_id"], "email": u["email"], "name": u.get("name"),
        "role": u.get("role", "seller"), "authProvider": u.get("authProvider", "password"),
        "subscriptionStatus": u.get("subscriptionStatus", "inactive"),
        "picture": u.get("picture"),
    }


async def _resolve_user(token: str):
    if not token:
        return None
    try:
        payload = security.decode_token(token)
        if payload.get("type") == "access":
            u = await db.users.find_one({"user_id": payload["sub"]}, {"_id": 0})
            if u:
                return u
    except Exception:
        pass
    sess = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if sess:
        exp = parse_dt(sess.get("expires_at"))
        if exp and exp > now():
            return await db.users.find_one({"user_id": sess["user_id"]}, {"_id": 0})
    return None


async def get_current_user(request: Request) -> dict:
    candidates = [request.cookies.get("access_token"), request.cookies.get("session_token")]
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        candidates.append(auth_header[7:])
    for tok in candidates:
        if tok:
            u = await _resolve_user(tok)
            if u:
                return u
    raise HTTPException(status_code=401, detail="Not authenticated")


# ======================= Auth routes =======================
@api.post("/auth/register")
async def register(body: RegisterIn, response: Response):
    email = body.email.lower()
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="Email already registered")
    user_id = new_id("user")
    doc = {
        "user_id": user_id, "email": email, "name": body.name,
        "password_hash": security.hash_password(body.password),
        "role": "seller", "authProvider": "password",
        "subscriptionStatus": "inactive", "created_at": iso(now()),
    }
    await db.users.insert_one(doc)
    set_jwt_cookies(response, user_id, email)
    return public_user(doc)


@api.post("/auth/login")
async def login(body: LoginIn, request: Request, response: Response):
    email = body.email.lower()
    ident = f"{request.client.host}:{email}"
    att = await db.login_attempts.find_one({"identifier": ident})
    if att and att.get("count", 0) >= 5:
        locked_until = parse_dt(att.get("locked_until"))
        if locked_until and locked_until > now():
            raise HTTPException(status_code=429, detail="Too many attempts. Try again later.")
    user = await db.users.find_one({"email": email})
    if not user or not user.get("password_hash") or not security.verify_password(body.password, user["password_hash"]):
        await db.login_attempts.update_one(
            {"identifier": ident},
            {"$inc": {"count": 1}, "$set": {"locked_until": iso(now() + timedelta(minutes=15))}},
            upsert=True,
        )
        raise HTTPException(status_code=401, detail="Invalid email or password")
    await db.login_attempts.delete_one({"identifier": ident})
    set_jwt_cookies(response, user["user_id"], email)
    return public_user(user)


@api.post("/auth/logout")
async def logout(response: Response):
    for c in ("access_token", "refresh_token", "session_token"):
        response.delete_cookie(c, path="/")
    return {"ok": True}


@api.get("/auth/me")
async def me(user=Depends(get_current_user)):
    return public_user(user)


@api.post("/auth/refresh")
async def refresh(request: Request, response: Response):
    tok = request.cookies.get("refresh_token")
    if not tok:
        raise HTTPException(status_code=401, detail="No refresh token")
    try:
        payload = security.decode_token(tok)
        if payload.get("type") != "refresh":
            raise HTTPException(status_code=401, detail="Invalid token type")
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    user = await db.users.find_one({"user_id": payload["sub"]}, {"_id": 0})
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    set_jwt_cookies(response, user["user_id"], user["email"])
    return public_user(user)


@api.post("/auth/forgot-password")
async def forgot_password(body: ForgotIn):
    email = body.email.lower()
    user = await db.users.find_one({"email": email})
    if user and user.get("authProvider") == "password":
        import secrets as _s
        token = _s.token_urlsafe(32)
        await db.password_reset_tokens.insert_one({
            "token": token, "user_id": user["user_id"],
            "expires_at": iso(now() + timedelta(hours=1)), "used": False,
        })
        link = f"{FRONTEND_URL}/reset-password?token={token}"
        logger.info(f"Password reset link: {link}")
        await email_service.send_reset_email(email, link)
    return {"ok": True, "message": "If that email exists, a reset link was sent."}


@api.post("/auth/reset-password")
async def reset_password(body: ResetIn):
    rec = await db.password_reset_tokens.find_one({"token": body.token})
    if not rec or rec.get("used"):
        raise HTTPException(status_code=400, detail="Invalid or used token")
    if parse_dt(rec["expires_at"]) < now():
        raise HTTPException(status_code=400, detail="Token expired")
    await db.users.update_one({"user_id": rec["user_id"]},
                              {"$set": {"password_hash": security.hash_password(body.password)}})
    await db.password_reset_tokens.update_one({"token": body.token}, {"$set": {"used": True}})
    return {"ok": True}


@api.post("/auth/google/session")
async def google_session(body: GoogleSessionIn, response: Response):
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.get("https://demobackend.emergentagent.com/auth/v1/env/oauth/session-data",
                        headers={"X-Session-ID": body.session_id})
    if r.status_code != 200:
        raise HTTPException(status_code=401, detail="Invalid session")
    data = r.json()
    email = data["email"].lower()
    user = await db.users.find_one({"email": email})
    if not user:
        user_id = new_id("user")
        user = {
            "user_id": user_id, "email": email, "name": data.get("name"),
            "picture": data.get("picture"), "role": "seller", "authProvider": "google",
            "subscriptionStatus": "inactive", "created_at": iso(now()),
        }
        await db.users.insert_one(user)
    else:
        await db.users.update_one({"email": email},
                                  {"$set": {"name": data.get("name"), "picture": data.get("picture")}})
    session_token = data["session_token"]
    await db.user_sessions.insert_one({
        "user_id": user["user_id"], "session_token": session_token,
        "expires_at": iso(now() + timedelta(days=7)), "created_at": iso(now()),
    })
    response.set_cookie("session_token", session_token, httponly=True, secure=True,
                        samesite="none", max_age=604800, path="/")
    return public_user(user)


# ======================= Store routes =======================
async def get_my_store(user):
    store = await db.stores.find_one({"sellerId": user["user_id"]}, {"_id": 0})
    return store


@api.post("/stores")
async def create_store(body: StoreIn, user=Depends(get_current_user)):
    slug = body.slug.lower().strip()
    if not SLUG_RE.match(slug):
        raise HTTPException(status_code=400, detail="Slug must be lowercase letters, numbers and hyphens")
    if await db.stores.find_one({"slug": slug}):
        raise HTTPException(status_code=400, detail="Slug already taken")
    if await get_my_store(user):
        raise HTTPException(status_code=400, detail="You already have a store")
    doc = {
        "store_id": new_id("store"), "sellerId": user["user_id"], "name": body.name,
        "slug": slug, "acceptanceWindowMinutes": body.acceptanceWindowMinutes,
        "created_at": iso(now()),
    }
    await db.stores.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/stores/me")
async def my_store(user=Depends(get_current_user)):
    store = await get_my_store(user)
    if not store:
        return None
    rp = await db.seller_gateways.find_one({"sellerId": user["user_id"]}, {"_id": 0})
    store["razorpayConnected"] = bool(rp)
    return store


@api.put("/stores/me")
async def update_store(body: StoreUpdateIn, user=Depends(get_current_user)):
    store = await get_my_store(user)
    if not store:
        raise HTTPException(status_code=404, detail="No store")
    upd = {k: v for k, v in body.model_dump().items() if v is not None}
    if upd:
        await db.stores.update_one({"store_id": store["store_id"]}, {"$set": upd})
    return await get_my_store(user)


@api.get("/shop/{slug}")
async def public_shop(slug: str):
    store = await db.stores.find_one({"slug": slug.lower()}, {"_id": 0})
    if not store:
        raise HTTPException(status_code=404, detail="Shop not found")
    seller = await db.users.find_one({"user_id": store["sellerId"]}, {"_id": 0})
    products = await db.products.find(
        {"storeSlug": slug.lower(), "active": True}, {"_id": 0}
    ).to_list(500)
    sub_status = (seller or {}).get("subscriptionStatus", "inactive")
    return {
        "store": {"name": store["name"], "slug": store["slug"]},
        "products": products,
        "showAds": sub_status != "active",
        "tier": PREMIUM_TIER if sub_status == "active" else FREE_TIER,
    }


# ======================= Seller gateway =======================
@api.post("/seller/razorpay")
async def connect_razorpay(body: RazorpayIn, user=Depends(get_current_user)):
    doc = {
        "sellerId": user["user_id"], "key_id": body.key_id,
        "key_secret_enc": security.encrypt_secret(body.key_secret),
        "webhook_secret_enc": security.encrypt_secret(body.webhook_secret) if body.webhook_secret else None,
        "updated_at": iso(now()),
    }
    await db.seller_gateways.update_one({"sellerId": user["user_id"]}, {"$set": doc}, upsert=True)
    return {"connected": True, "key_id_last4": body.key_id[-4:]}


@api.get("/seller/razorpay")
async def get_razorpay(user=Depends(get_current_user)):
    rp = await db.seller_gateways.find_one({"sellerId": user["user_id"]}, {"_id": 0})
    if not rp:
        return {"connected": False}
    return {"connected": True, "key_id_last4": rp["key_id"][-4:],
            "webhookConfigured": bool(rp.get("webhook_secret_enc"))}


@api.delete("/seller/razorpay")
async def disconnect_razorpay(user=Depends(get_current_user)):
    await db.seller_gateways.delete_one({"sellerId": user["user_id"]})
    return {"connected": False}


# ======================= Products =======================
@api.post("/products")
async def create_product(body: ProductIn, user=Depends(get_current_user)):
    store = await get_my_store(user)
    if not store:
        raise HTTPException(status_code=400, detail="Create a store first")
    doc = body.model_dump()
    doc.update({"product_id": new_id("prod"), "sellerId": user["user_id"],
                "storeSlug": store["slug"], "created_at": iso(now())})
    await db.products.insert_one(doc)
    doc.pop("_id", None)
    return doc


@api.get("/products")
async def my_products(user=Depends(get_current_user)):
    return await db.products.find({"sellerId": user["user_id"]}, {"_id": 0}).to_list(500)


@api.put("/products/{product_id}")
async def update_product(product_id: str, body: ProductIn, user=Depends(get_current_user)):
    prod = await db.products.find_one({"product_id": product_id, "sellerId": user["user_id"]})
    if not prod:
        raise HTTPException(status_code=404, detail="Product not found")
    await db.products.update_one({"product_id": product_id}, {"$set": body.model_dump()})
    return await db.products.find_one({"product_id": product_id}, {"_id": 0})


@api.delete("/products/{product_id}")
async def delete_product(product_id: str, user=Depends(get_current_user)):
    res = await db.products.delete_one({"product_id": product_id, "sellerId": user["user_id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Product not found")
    return {"ok": True}


# ======================= Orders =======================
def sanitize_order(o: dict, for_buyer=False) -> dict:
    o = dict(o)
    o.pop("_id", None)
    o.pop("otpCodeHash", None)
    otp_enc = o.pop("otpEnc", None)
    if for_buyer and otp_enc:
        try:
            o["otp"] = security.decrypt_secret(otp_enc)
        except Exception:
            pass
    return o


async def finalize_if_expired(order: dict) -> dict:
    if order.get("status") == "delivered_confirmed":
        exp = parse_dt(order.get("windowExpiresAt"))
        if exp and now() >= exp:
            await db.orders.update_one({"order_id": order["order_id"]},
                                       {"$set": {"status": "completed", "completedAt": iso(now())}})
            order["status"] = "completed"
            order["completedAt"] = iso(now())
    return order


@api.post("/orders")
async def create_order(body: OrderIn):
    store = await db.stores.find_one({"slug": body.storeSlug.lower()}, {"_id": 0})
    if not store:
        raise HTTPException(status_code=404, detail="Store not found")
    items = []
    total = 0.0
    for it in body.items:
        prod = await db.products.find_one({"product_id": it.productId, "active": True}, {"_id": 0})
        if not prod or prod["storeSlug"] != store["slug"]:
            raise HTTPException(status_code=400, detail=f"Invalid product {it.productId}")
        unit = float(prod["price"])
        for g in prod.get("optionGroups", []):
            gname = g["name"]
            if gname not in it.optionSelections:
                raise HTTPException(status_code=400, detail=f"Select an option for {gname}")
            chosen = next((o for o in g["options"] if o["label"] == it.optionSelections[gname]), None)
            if not chosen:
                raise HTTPException(status_code=400, detail=f"Invalid option for {gname}")
            unit += float(chosen.get("priceDelta") or 0)
        line_total = unit * it.quantity
        total += line_total
        items.append({"productId": it.productId, "title": prod["title"],
                      "optionSelections": it.optionSelections, "quantity": it.quantity,
                      "unitPrice": unit})

    window = body.acceptanceWindowMinutes or store.get("acceptanceWindowMinutes", DEFAULT_WINDOW_MIN)
    order_id = new_id("ord")
    doc = {
        "order_id": order_id, "buyerName": body.buyerName, "buyerEmail": body.buyerEmail.lower(),
        "sellerId": store["sellerId"], "storeSlug": store["slug"], "items": items,
        "amount": round(total, 2), "status": "placed",
        "otpCodeHash": None, "otpEnc": None, "otpGeneratedAt": None, "otpAttempts": 0,
        "otpLocked": False, "deliveryConfirmedAt": None,
        "acceptanceWindowMinutes": window, "windowExpiresAt": None,
        "disputeRaised": False, "disputeReason": None,
        "razorpayOrderId": None, "razorpayKeyId": None, "mockPayment": False, "created_at": iso(now()),
    }

    gateway = await db.seller_gateways.find_one({"sellerId": store["sellerId"]})
    rp_order_id = None
    rp_key_id = None
    if gateway:
        try:
            key_id = gateway["key_id"]
            secret = security.decrypt_secret(gateway["key_secret_enc"])
            rc = razorpay.Client(auth=(key_id, secret))
            rp = rc.order.create({"amount": int(round(total * 100)), "currency": "INR",
                                  "receipt": order_id[:40], "payment_capture": 1})
            rp_order_id = rp["id"]
            rp_key_id = key_id
            doc["razorpayOrderId"] = rp_order_id
            doc["razorpayKeyId"] = rp_key_id
        except Exception as e:
            logger.error(f"Razorpay order creation failed: {e}")
            doc["mockPayment"] = True
    else:
        doc["mockPayment"] = True

    await db.orders.insert_one(doc)

    seller = await db.users.find_one({"user_id": store["sellerId"]}, {"_id": 0})
    if seller:
        try:
            await email_service.send_new_order_email(
                seller["email"], seller.get("name"), doc, f"{FRONTEND_URL}/orders/{order_id}")
        except Exception as e:
            logger.error(f"order email failed: {e}")

    return {"orderId": order_id, "amount": doc["amount"], "razorpayOrderId": rp_order_id,
            "razorpayKeyId": rp_key_id, "needsMockPay": doc["mockPayment"]}


@api.get("/orders")
async def list_orders(status: Optional[str] = Query(None), user=Depends(get_current_user)):
    q = {"sellerId": user["user_id"]}
    if status:
        q["status"] = status
    orders = await db.orders.find(q, {"_id": 0}).sort("created_at", -1).to_list(1000)
    out = []
    for o in orders:
        o = await finalize_if_expired(o)
        out.append(sanitize_order(o))
    return out


@api.get("/orders/{order_id}")
async def seller_order_detail(order_id: str, user=Depends(get_current_user)):
    o = await db.orders.find_one({"order_id": order_id, "sellerId": user["user_id"]})
    if not o:
        raise HTTPException(status_code=404, detail="Order not found")
    o = await finalize_if_expired(o)
    return sanitize_order(o)


@api.get("/buyer/orders/{order_id}")
async def buyer_order_detail(order_id: str, email: str = Query(...)):
    o = await db.orders.find_one({"order_id": order_id})
    if not o or o["buyerEmail"] != email.lower():
        raise HTTPException(status_code=404, detail="Order not found")
    o = await finalize_if_expired(o)
    return sanitize_order(o, for_buyer=True)


@api.post("/orders/{order_id}/simulate-payment")
async def simulate_payment(order_id: str):
    """MOCKED payment success for testing when a real Razorpay account is not connected."""
    o = await db.orders.find_one({"order_id": order_id})
    if not o:
        raise HTTPException(status_code=404, detail="Order not found")
    if o["status"] != "placed":
        raise HTTPException(status_code=400, detail="Order is not awaiting payment")
    await db.orders.update_one({"order_id": order_id},
                               {"$set": {"status": "paid", "paidAt": iso(now())}})
    return {"status": "paid"}


@api.post("/webhooks/razorpay")
async def razorpay_webhook(request: Request):
    payload = await request.body()
    signature = request.headers.get("X-Razorpay-Signature", "")
    try:
        data = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid payload")
    entity = (((data.get("payload") or {}).get("payment") or {}).get("entity") or {})
    rp_order_id = entity.get("order_id")
    if not rp_order_id:
        return {"status": "ignored"}
    order = await db.orders.find_one({"razorpayOrderId": rp_order_id})
    if not order:
        return {"status": "ignored"}
    gateway = await db.seller_gateways.find_one({"sellerId": order["sellerId"]})
    if gateway and gateway.get("webhook_secret_enc"):
        secret = security.decrypt_secret(gateway["webhook_secret_enc"])
        expected = hmac.new(secret.encode(), payload, hashlib.sha256).hexdigest()
        if not hmac.compare_digest(expected, signature):
            raise HTTPException(status_code=400, detail="Invalid signature")
    if data.get("event") in ("payment.captured", "order.paid") and order["status"] == "placed":
        await db.orders.update_one({"order_id": order["order_id"]},
                                   {"$set": {"status": "paid", "paidAt": iso(now())}})
    return {"status": "ok"}


@api.post("/orders/{order_id}/ship")
async def ship_order(order_id: str, user=Depends(get_current_user)):
    o = await db.orders.find_one({"order_id": order_id, "sellerId": user["user_id"]})
    if not o:
        raise HTTPException(status_code=404, detail="Order not found")
    if o["status"] != "paid":
        raise HTTPException(status_code=400, detail="Order must be paid before shipping")
    otp = security.generate_otp()
    await db.orders.update_one({"order_id": order_id}, {"$set": {
        "status": "shipped", "otpCodeHash": security.hash_otp(otp),
        "otpEnc": security.encrypt_secret(otp), "otpGeneratedAt": iso(now()),
        "otpAttempts": 0, "otpLocked": False, "shippedAt": iso(now()),
    }})
    try:
        await email_service.send_otp_email(o["buyerEmail"], o["buyerName"], otp,
                                            f"{FRONTEND_URL}/order/{order_id}")
    except Exception as e:
        logger.error(f"otp email failed: {e}")
    return {"status": "shipped"}


@api.post("/orders/{order_id}/out-for-delivery")
async def out_for_delivery(order_id: str, user=Depends(get_current_user)):
    o = await db.orders.find_one({"order_id": order_id, "sellerId": user["user_id"]})
    if not o:
        raise HTTPException(status_code=404, detail="Order not found")
    if o["status"] != "shipped":
        raise HTTPException(status_code=400, detail="Order must be shipped first")
    await db.orders.update_one({"order_id": order_id}, {"$set": {"status": "delivered_pending_otp"}})
    return {"status": "delivered_pending_otp"}


@api.post("/orders/{order_id}/confirm-delivery")
async def confirm_delivery(order_id: str, body: OtpIn, user=Depends(get_current_user)):
    o = await db.orders.find_one({"order_id": order_id, "sellerId": user["user_id"]})
    if not o:
        raise HTTPException(status_code=404, detail="Order not found")
    if o["status"] not in ("shipped", "delivered_pending_otp"):
        raise HTTPException(status_code=400, detail="Order not ready for delivery confirmation")
    if o.get("otpLocked"):
        raise HTTPException(status_code=423, detail="OTP locked after too many failed attempts")
    gen = parse_dt(o.get("otpGeneratedAt"))
    if not o.get("otpCodeHash") or not gen:
        raise HTTPException(status_code=400, detail="No OTP issued for this order")
    if now() > gen + timedelta(minutes=OTP_EXPIRY_MIN):
        raise HTTPException(status_code=400, detail="OTP expired")
    if not security.verify_otp(body.otp, o["otpCodeHash"]):
        attempts = o.get("otpAttempts", 0) + 1
        locked = attempts >= OTP_MAX_ATTEMPTS
        await db.orders.update_one({"order_id": order_id},
                                   {"$set": {"otpAttempts": attempts, "otpLocked": locked}})
        detail = "OTP locked after too many failed attempts" if locked else f"Invalid OTP ({attempts}/{OTP_MAX_ATTEMPTS})"
        raise HTTPException(status_code=400, detail=detail)
    confirmed = now()
    window = o.get("acceptanceWindowMinutes", DEFAULT_WINDOW_MIN)
    await db.orders.update_one({"order_id": order_id}, {"$set": {
        "status": "delivered_confirmed", "deliveryConfirmedAt": iso(confirmed),
        "windowExpiresAt": iso(confirmed + timedelta(minutes=window)),
    }})
    return {"status": "delivered_confirmed", "windowExpiresAt": iso(confirmed + timedelta(minutes=window))}


@api.post("/buyer/orders/{order_id}/dispute")
async def raise_dispute(order_id: str, body: DisputeIn, email: str = Query(...)):
    o = await db.orders.find_one({"order_id": order_id})
    if not o or o["buyerEmail"] != email.lower():
        raise HTTPException(status_code=404, detail="Order not found")
    o = await finalize_if_expired(o)
    if o["status"] == "completed":
        raise HTTPException(status_code=400, detail="Acceptance window has closed. No refunds possible.")
    if o["status"] != "delivered_confirmed":
        raise HTTPException(status_code=400, detail="Disputes are only allowed after delivery is confirmed")
    exp = parse_dt(o.get("windowExpiresAt"))
    if exp and now() >= exp:
        raise HTTPException(status_code=400, detail="Acceptance window has closed. No refunds possible.")
    await db.orders.update_one({"order_id": order_id}, {"$set": {
        "status": "disputed", "disputeRaised": True, "disputeReason": body.reason,
        "disputedAt": iso(now()),
    }})
    return {"status": "disputed"}


# ======================= Subscription (MOCKED checkout) =======================
@api.get("/subscription")
async def get_subscription(user=Depends(get_current_user)):
    return {"subscriptionStatus": user.get("subscriptionStatus", "inactive"),
            "premiumTier": PREMIUM_TIER, "freeTier": FREE_TIER}


@api.post("/subscription/checkout")
async def subscription_checkout(user=Depends(get_current_user)):
    """MOCKED: real deployment would open a Razorpay subscription checkout for the platform account."""
    return {"mock": True, "message": f"Mock checkout for {PREMIUM_TIER}. Confirm to simulate the webhook.",
            "premiumTier": PREMIUM_TIER}


@api.post("/subscription/simulate")
async def subscription_simulate(body: SubSimIn, user=Depends(get_current_user)):
    """MOCKED webhook: simulates payment success/cancel updating subscriptionStatus."""
    if body.status not in ("active", "inactive"):
        raise HTTPException(status_code=400, detail="status must be active or inactive")
    await db.users.update_one({"user_id": user["user_id"]},
                              {"$set": {"subscriptionStatus": body.status}})
    return {"subscriptionStatus": body.status}


@api.get("/")
async def root():
    return {"service": "Marketo API", "status": "ok"}


app.include_router(api)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[FRONTEND_URL, "http://localhost:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ======================= Startup: indexes + seed =======================
async def seed():
    await db.users.create_index("email", unique=True)
    await db.users.create_index("user_id", unique=True)
    await db.stores.create_index("slug", unique=True)
    await db.products.create_index("storeSlug")
    await db.orders.create_index("order_id", unique=True)
    await db.orders.create_index("razorpayOrderId")
    await db.password_reset_tokens.create_index("expires_at", expireAfterSeconds=0)
    await db.user_sessions.create_index("session_token")

    async def ensure_seller(email, password, name, slug, store_name):
        u = await db.users.find_one({"email": email})
        if not u:
            uid = new_id("user")
            u = {"user_id": uid, "email": email, "name": name,
                 "password_hash": security.hash_password(password), "role": "seller",
                 "authProvider": "password", "subscriptionStatus": "inactive",
                 "created_at": iso(now())}
            await db.users.insert_one(u)
        s = await db.stores.find_one({"sellerId": u["user_id"]})
        if not s and not await db.stores.find_one({"slug": slug}):
            await db.stores.insert_one({"store_id": new_id("store"), "sellerId": u["user_id"],
                                        "name": store_name, "slug": slug,
                                        "acceptanceWindowMinutes": DEFAULT_WINDOW_MIN,
                                        "created_at": iso(now())})
        return u

    owner = await ensure_seller(os.environ["ADMIN_EMAIL"], os.environ["ADMIN_PASSWORD"],
                                "Marketo Owner", "demo-store", "Demo Store")
    await ensure_seller("seller2@marketo-demo.com", "Seller2@2026", "Artisan Seller",
                        "artisan-shop", "Artisan Shop")

    if await db.products.count_documents({"storeSlug": "demo-store"}) == 0:
        await db.products.insert_many([
            {"product_id": new_id("prod"), "sellerId": owner["user_id"], "storeSlug": "demo-store",
             "title": "Organic Honey (500g)", "description": "Raw wildflower honey",
             "price": 350.0, "stock": 40, "optionGroups": [], "active": True,
             "image": None, "created_at": iso(now())},
            {"product_id": new_id("prod"), "sellerId": owner["user_id"], "storeSlug": "demo-store",
             "title": "Cotton T-Shirt", "description": "Handmade, soft cotton",
             "price": 600.0, "stock": None, "active": True, "image": None,
             "optionGroups": [{"name": "Size", "options": [
                 {"label": "S", "priceDelta": 0, "stock": 10},
                 {"label": "M", "priceDelta": 0, "stock": 15},
                 {"label": "L", "priceDelta": 50, "stock": 8}]}],
             "created_at": iso(now())},
        ])


@app.on_event("startup")
async def on_startup():
    try:
        await seed()
        logger.info("Marketo startup seed complete")
    except Exception as e:
        logger.error(f"seed error: {e}")


@app.on_event("shutdown")
async def on_shutdown():
    client.close()
