from typing import Literal
import asyncio
from unicodedata import normalize
from . import owner_notifications
from .manager_notifications import router as manager_notifications_router
from .submission_tracking import ensure_tracking
from contextlib import asynccontextmanager
import json
from psycopg.types.json import Jsonb
from urllib.parse import urlsplit
from fastapi import FastAPI, APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator
from fastapi.middleware.cors import CORSMiddleware
from .config import settings
from .db import pool, open_pool, close_pool
from .auth import require_roles, verify_password, create_token
from .attribution import record_conversion
from .admin_accounts import admin_accounts
from .media_cleanup import media_cleanup
from .property_codes import property_codes,allocate_code,creation_code,finish_reservation
from uuid import UUID
from psycopg.errors import CheckViolation, UndefinedColumn
from . import market
from .seller_auth import seller,require_seller,normalize_phone
from .crm import crm
from .agency import router as agency_router,configure as configure_agency
from .thumbnails import router as thumbnails_router
from .availability import router as availability_router
from .private_media import router as private_media_router
from .inquiries import router as inquiry_router
from .launch import launch,MediaItem,validate_media,limit_request,public_page,SAMPLE_LAND_FRONTS_SQL,PUBLIC_SELECT,FEATURED_ORDER
from fastapi import Request
from starlette.responses import JSONResponse

HOUSE_CONDITIONS = ("نوساز", "کلنگی", "نیمه‌کاره", "چند سال ساخت")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Enable this only when DATABASE_URL points to a real/staging PostgreSQL instance.
    open_pool();stop=asyncio.Event();task=asyncio.create_task(owner_notifications.worker(stop))
    try:yield
    finally:
        stop.set();await task;close_pool()

app = FastAPI(title="Evaz Property Index API", version="0.1.0", lifespan=lifespan)
app.include_router(manager_notifications_router)

app.include_router(private_media_router)
app.include_router(availability_router)
app.include_router(thumbnails_router)

@app.middleware('http')
async def private_media_cache_policy(request,call_next):
    response=await call_next(request)
    if any(request.url.path.startswith('/api/'+role+'/') for role in ('seller','agency','admin')):
        response.headers['Cache-Control']='private,no-store'
        response.headers['X-Content-Type-Options']='nosniff'
        response.headers['X-Robots-Tag']='noindex, nofollow'
        response.headers['Referrer-Policy']='no-referrer'
    return response

@app.exception_handler(CheckViolation)
async def media_reference_conflict(request,exc):
    if exc.diag.constraint_name=='media_cleanup_reference_guard':
        return JSONResponse(status_code=409,content={'detail':'یکی از فایل‌ها در حال حذف است یا قبلاً حذف شده؛ فایل را دوباره بارگذاری کنید.'})
    return JSONResponse(status_code=500,content={'detail':'ذخیرهٔ اطلاعات انجام نشد؛ ورودی‌ها را بررسی کنید.'})
app.add_middleware(CORSMiddleware, allow_origins=[x.strip() for x in settings.allowed_origins.split(",")], allow_credentials=True, allow_methods=["GET","POST","PUT","DELETE"], allow_headers=["Authorization","Content-Type"], expose_headers=["X-Export-Count"])

public = APIRouter(prefix="/api/public", tags=["public"])
admin = APIRouter(prefix="/api/admin", tags=["admin"])

NATIONAL_STAGES = ('مرحله اولیه','دیوارچینی‌شده','مرحله سقف اول','مرحله سقف دوم','اتمام اسکلت کامل','اسکلت + تأسیسات کامل','تأسیسات + نما','کامل‌شده')

class SellerSubmissionIn(BaseModel):
    request_id: str | None = Field(default=None, pattern=r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$')
    analytics:dict|None=None
    seller_name: str = Field(default="", max_length=120)
    seller_phone: str = Field(min_length=10, max_length=20, pattern=r'^\+?[0-9۰-۹٠-٩\s\-]{10,20}$')
    kind: str
    media: list[MediaItem] = Field(default_factory=list, max_length=14)
    neighborhood: str | None = Field(default=None, max_length=120)
    region_key: str = Field(min_length=1, max_length=30)
    area_m2: float | None = Field(default=None, gt=0)
    building_area_m2: float | None = Field(default=None, gt=0)
    land_length_m: float | None = Field(default=None, gt=0)
    land_width_m: float | None = Field(default=None, gt=0)
    land_frontage_type: Literal['تک بر', 'دو بر', 'دو کله', 'سه بر'] | None = None
    commercial_area_m2: float | None = Field(default=None, gt=0)
    street_frontage_m: float | None = Field(default=None, gt=0)
    usage_type: str | None = None
    house_condition: str | None = None
    bedrooms: int | None = Field(default=None, ge=0)
    floor_count: int | None = Field(default=None, gt=0)
    build_year: int | None = None
    mehr_section: str | None = None
    mehr_level: str | None = None
    national_phase: str | None = None
    national_block: str | None = Field(default=None, max_length=30)
    national_level: str | None = None
    national_stage: str | None = None
    latitude:float|None=Field(default=None,ge=-90,le=90)
    longitude:float|None=Field(default=None,ge=-180,le=180)
    asking_price_toman: int = Field(gt=0, le=9000000000000000)
    extra_details: str | None = Field(default=None, max_length=2000)
    website: str = ''  # Spam trap: ordinary users never see this input.

    @model_validator(mode='after')
    def check_kind(self):
        if self.kind not in ('land','villa','apartment','mehr','national','shop','garden'):
            raise ValueError('نوع ملک معتبر نیست')
        area=self.commercial_area_m2 if self.kind=='shop' else self.building_area_m2 if self.kind in ('apartment','mehr','national') else self.area_m2
        if not area:raise ValueError('متراژ را وارد کنید')
        if self.kind!='land':self.land_frontage_type=None
        if (self.latitude is None)!=(self.longitude is None):raise ValueError('هر دو مختصات باید با هم وارد شوند')
        for value,allowed in [(self.usage_type,('مسکونی','تجاری')),(self.house_condition,HOUSE_CONDITIONS),(self.mehr_section,('محلی','فرهنگیان')),(self.mehr_level,('بالا','پایین')),(self.national_phase,('1','2','3','4','5')),(self.national_level,('بالا','پایین','نامشخص')),(self.national_stage,NATIONAL_STAGES)]:
            if value and value not in allowed:raise ValueError('مشخصات اختیاری معتبر نیست')
        if self.national_block and not self.national_block.isdecimal():raise ValueError('شماره بلوک معتبر نیست')
        return self

class PublicContactSubscriptionIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=10, max_length=20, pattern=r'^\+?[0-9۰-۹٠-٩\s\-]{10,20}$')
    sms_opt_in: bool = False
    whatsapp_opt_in: bool = False
    website: str = Field(default='', max_length=200)  # Honeypot; ordinary visitors never see it.

    @model_validator(mode='after')
    def require_channel_consent(self):
        if not self.website and not (self.sms_opt_in or self.whatsapp_opt_in):
            raise ValueError('حداقل یکی از راه‌های دریافت پیام را انتخاب کنید')
        return self


@public.post('/contact-subscriptions', status_code=201)
def create_public_contact_subscription(payload: PublicContactSubscriptionIn, request: Request):
    limit_request(request,"subscriptions",10,3600)
    # Bots filling the hidden field receive the same generic response without a database write.
    if payload.website:
        return {'message': 'درخواست شما ثبت شد. از همراهی شما سپاسگزاریم.'}
    phone = normalize_phone(payload.phone)
    name = payload.name.strip()
    if len(name) < 2:
        raise HTTPException(422, 'نام معتبر نیست')
    sms_source = 'فرم عضویت عمومی سایت؛ رضایت صریح برای پیامک'
    whatsapp_source = 'فرم عضویت عمومی سایت؛ رضایت صریح برای واتساپ'
    with pool.connection() as conn:
        try:
            conn.execute('''INSERT INTO app.customer_contacts AS existing
              (phone,name,source,marketing_opt_in,consent_at,consent_source,
               whatsapp_opt_in,whatsapp_consent_at,whatsapp_consent_source)
              VALUES (%s,%s,'website_form',%s,CASE WHEN %s THEN now() END,
                CASE WHEN %s THEN %s END,%s,CASE WHEN %s THEN now() END,
                CASE WHEN %s THEN %s END)
              ON CONFLICT (phone) DO UPDATE SET
                name=CASE WHEN btrim(existing.name)='' THEN EXCLUDED.name ELSE existing.name END,
                marketing_opt_in=existing.marketing_opt_in OR EXCLUDED.marketing_opt_in,
                consent_at=CASE WHEN EXCLUDED.marketing_opt_in THEN now() ELSE existing.consent_at END,
                consent_source=CASE WHEN EXCLUDED.marketing_opt_in THEN EXCLUDED.consent_source ELSE existing.consent_source END,
                whatsapp_opt_in=existing.whatsapp_opt_in OR EXCLUDED.whatsapp_opt_in,
                whatsapp_consent_at=CASE WHEN EXCLUDED.whatsapp_opt_in THEN now() ELSE existing.whatsapp_consent_at END,
                whatsapp_consent_source=CASE WHEN EXCLUDED.whatsapp_opt_in THEN EXCLUDED.whatsapp_consent_source ELSE existing.whatsapp_consent_source END''',
              (phone, name, payload.sms_opt_in, payload.sms_opt_in, payload.sms_opt_in, sms_source,
               payload.whatsapp_opt_in, payload.whatsapp_opt_in, payload.whatsapp_opt_in, whatsapp_source))
            conn.commit()
        except Exception:
            conn.rollback()
            raise
    return {'message': 'درخواست شما ثبت شد. از همراهی شما سپاسگزاریم.'}


@public.get('/region-counts')
def public_region_counts():
    # Match the public search criteria without its pagination.
    sql = """SELECT r.slug, r.name, count(active.region_key) AS total
             FROM app.regions r
             LEFT JOIN (""" + PUBLIC_SELECT + """) active ON active.region_key=r.slug
             WHERE r.is_public AND r.slug LIKE 'R-%'
             GROUP BY r.slug, r.name""" + market.ORDER
    with pool.connection() as conn:
        rows = conn.execute(sql).fetchall()
    return {'items': [dict(row) for row in rows]}


@public.get('/submission-regions')
def public_submission_regions():
    with pool.connection() as conn:
        rows = conn.execute("SELECT slug,name FROM app.regions WHERE is_public=true AND slug LIKE 'R-%'" + market.ORDER).fetchall()
    return {'items':[dict(r) for r in rows]}

@seller.post('/property-submissions', status_code=201)
def create_seller_submission(payload: SellerSubmissionIn, request: Request, user=Depends(require_seller)):
    limit_request(request,"seller-submission",10,3600,str(user["id"]))
    if payload.website:
        return {'message':'درخواست شما برای بررسی دریافت شد.'}
    if not payload.request_id:
        validate_media(payload.media,{**user,'role':'seller'},payload.kind in ('villa','apartment','mehr','national'))
    data=payload.model_dump(exclude={'seller_name','seller_phone','website','analytics'})
    with pool.connection() as conn:
        ensure_tracking(conn)
        # A transaction-scoped lock makes concurrent retries return the same receipt.
        if payload.request_id:
            conn.execute('SELECT pg_advisory_xact_lock(hashtextextended(%s,0))',('seller-submit:'+str(user['id'])+':'+payload.request_id,))
            existing=conn.execute("SELECT id,tracking_code,details FROM app.property_submissions WHERE seller_id=%s AND details->>'request_id'=%s LIMIT 1",(user['id'],payload.request_id)).fetchone()
            if existing:
                if {k:v for k,v in existing['details'].items() if not k.startswith('_')} != data:
                    raise HTTPException(409,'درخواست قبلی با این شناسه ثبت شده است. ابتدا درخواست‌های من را بررسی کنید؛ برای ملک دیگری، فرم تازه باز کنید.')
                return {'id':str(existing['id']),'tracking_code':existing['tracking_code'],'message':'این درخواست قبلاً ثبت شده است؛ می‌توانید آن را در حساب من پیگیری کنید.'}
        if payload.request_id:
            validate_media(payload.media,{**user,'role':'seller'},payload.kind in ('villa','apartment','mehr','national'))
        if payload.region_key and not conn.execute('SELECT 1 FROM app.regions WHERE slug=%s AND is_public=true AND slug LIKE %s', (payload.region_key,'R-%')).fetchone():
            raise HTTPException(422, 'منطقهٔ زمین معتبر نیست')
        row=conn.execute('''INSERT INTO app.property_submissions(seller_name,seller_phone,seller_id,kind,details)
          VALUES (%s,%s,%s,%s,%s) RETURNING id,tracking_code''', ((user.get('name') or payload.seller_name or 'فروشنده').strip(),user['phone'],user['id'],payload.kind,Jsonb(data))).fetchone()
        owner_notifications.enqueue(conn,row['id'])
        record_conversion(conn,'property_submit','/register',payload.analytics)
        conn.commit()
    return {'id':str(row['id']),'tracking_code':row['tracking_code'],'message':'درخواست شما ثبت شد. پس از بررسی و تأیید مدیر، آگهی در سایت منتشر می‌شود.'}

class SellerRevisionIn(SellerSubmissionIn):
    expected_revision:int=Field(ge=0)

@seller.get('/property-submissions/{submission_id}')
def seller_submission_for_revision(submission_id:UUID,user=Depends(require_seller)):
    with pool.connection() as conn:
        row=conn.execute('SELECT id,kind,status,details FROM app.property_submissions WHERE id=%s AND seller_id=%s',(submission_id,user['id'])).fetchone()
    if not row:raise HTTPException(404,'درخواست پیدا نشد')
    if row['status'] not in ('pending','rejected'):raise HTTPException(409,'درخواست بررسی‌شده قابل ویرایش نیست')
    details=row['details'] or {}
    return {'id':str(row['id']),'kind':row['kind'],'details':{k:v for k,v in details.items() if not k.startswith('_')},
      'review_note':details.get('_review_note',''),'revision':details.get('_revision',0)}

@seller.put('/property-submissions/{submission_id}/resubmit')
def resubmit_seller_submission(submission_id:UUID,payload:SellerRevisionIn,request:Request,user=Depends(require_seller)):
    if not payload.request_id:raise HTTPException(422,'شناسهٔ ارسال مجدد لازم است')
    if payload.website:raise HTTPException(422,'فرم معتبر نیست')
    limit_request(request,'seller-resubmit',10,3600,str(user['id']))
    data=payload.model_dump(exclude={'seller_name','seller_phone','website','analytics','expected_revision'})
    with pool.connection() as conn:
        with conn.transaction():
            row=conn.execute('SELECT id,status,details FROM app.property_submissions WHERE id=%s AND seller_id=%s FOR UPDATE',(submission_id,user['id'])).fetchone()
            if not row:raise HTTPException(404,'درخواست پیدا نشد')
            previous=row['details'] or {}
            if previous.get('request_id')==payload.request_id:
                if {k:v for k,v in previous.items() if not k.startswith('_')}!=data:raise HTTPException(409,'همین ارسال با مشخصات دیگری ثبت شده؛ وضعیت حساب را بررسی کنید.')
                return {'id':str(row['id']),'message':'نسخهٔ اصلاح‌شده قبلاً دریافت شده است.'}
            if row['status'] not in ('pending','rejected') or previous.get('_revision',0)!=payload.expected_revision:
                raise HTTPException(409,'وضعیت درخواست تغییر کرده؛ درخواست‌های من را تازه کنید.')
            validate_media(payload.media,{**user,'role':'seller'},payload.kind in ('villa','apartment','mehr','national'))
            if payload.region_key and not conn.execute('SELECT 1 FROM app.regions WHERE slug=%s AND is_public=true AND slug LIKE %s',(payload.region_key,'R-%')).fetchone():
                raise HTTPException(422,'منطقهٔ زمین معتبر نیست')
            data['_revision']=payload.expected_revision+1
            conn.execute("""UPDATE app.property_submissions SET seller_name=%s,seller_phone=%s,kind=%s,details=jsonb_set(%s::jsonb,'{_resubmitted_at}',to_jsonb(now())),
              status='pending',approved_property_code=NULL,reviewed_at=NULL,reviewed_by=NULL WHERE id=%s""",
              ((user.get('name') or payload.seller_name or 'فروشنده').strip(),user['phone'],payload.kind,Jsonb(data),submission_id))
            if row['status']=='rejected':owner_notifications.enqueue(conn,submission_id,payload.expected_revision+1)
    return {'id':str(row['id']),'message':'همان درخواست با اصلاحات شما دوباره برای بررسی ارسال شد.'}

@admin.get('/submission-notifications')
def submission_notifications(user=Depends(require_roles('owner','admin','data_entry'))):
    with pool.connection() as conn:
        row=conn.execute("SELECT count(*) AS count,max(COALESCE((details->>'_resubmitted_at')::timestamptz,created_at)) AS latest FROM app.property_submissions WHERE status='pending'").fetchone()
        states=conn.execute("SELECT action,count(*) AS count FROM app.audit_logs WHERE entity_type='owner_notification' AND created_at>now()-interval '7 days' GROUP BY action").fetchall()
    return {'count':row['count'],'latest':row['latest'],'sms_enabled':False,'sms_configured':owner_notifications.owner_notification_configured(),'sms_states':{x['action']:x['count'] for x in states}}

@admin.get('/property-submissions')
def list_seller_submissions(user=Depends(require_roles('owner','admin','data_entry'))):
    with pool.connection() as conn:
        rows=conn.execute('''SELECT id,created_at,status,seller_name,seller_phone,kind,details
          FROM app.property_submissions WHERE status='pending' ORDER BY COALESCE((details->>'_resubmitted_at')::timestamptz,created_at) DESC LIMIT 200''').fetchall()
    return {'items':[dict(r) for r in rows]}

class SubmissionDecision(BaseModel):
    status: str
    approved_property_code: str | None = None
    note:str=Field(default='',max_length=1000)
    expected_revision:int|None=Field(default=None,ge=0)

@admin.post('/property-submissions/{submission_id}/decision')
def decide_seller_submission(submission_id: UUID, payload: SubmissionDecision,
                             user=Depends(require_roles('owner','admin','data_entry'))):
    if payload.status=='rejected' and len(payload.note.strip())<3:
        raise HTTPException(422,'دلیل رد درخواست را با حداقل ۳ نویسه بنویسید')
    if payload.status not in ('approved','rejected'):
        raise HTTPException(422,'تصمیم معتبر نیست')
    with pool.connection() as conn:
        with conn.transaction():
            row=conn.execute('SELECT status,details FROM app.property_submissions WHERE id=%s FOR UPDATE',(submission_id,)).fetchone()
            if not row: raise HTTPException(404,'درخواست پیدا نشد')
            if row['status']!='pending': raise HTTPException(409,'این درخواست قبلاً بررسی شده است')
            if payload.expected_revision is not None and (row['details'] or {}).get('_revision',0)!=payload.expected_revision:raise HTTPException(409,'فروشنده درخواست را ویرایش کرده است؛ فهرست درخواست‌ها را تازه کنید.')
            if payload.status=='approved':
                if not payload.approved_property_code or not conn.execute('SELECT 1 FROM app.properties WHERE public_code=%s',(payload.approved_property_code,)).fetchone():
                    raise HTTPException(422,'برای تأیید، ملک ثبت‌شده را مشخص کنید')
            conn.execute('''UPDATE app.property_submissions SET status=%s,approved_property_code=%s,
              details=jsonb_set(details,'{_review_note}',to_jsonb(%s::text)),reviewed_at=now(),reviewed_by=%s WHERE id=%s''',
              (payload.status,payload.approved_property_code if payload.status=='approved' else None,payload.note.strip(),user['sub'],submission_id))
            conn.execute("""INSERT INTO app.audit_logs(user_id,action,entity_type,entity_id,after_data)
              VALUES (%s,%s,'seller_submission',%s,%s)""",(user['sub'],payload.status,submission_id,Jsonb({'note':payload.note.strip()})))
    return {'status':payload.status}

class PropertyIn(BaseModel):
    public_code: str | None = Field(default=None, min_length=1, max_length=80)
    property_type_id: str
    area_m2: float | None = Field(default=None, gt=0)
    building_area_m2: float | None = Field(default=None, gt=0)
    floor: int | None = None
    build_year: int | None = None

class ListingIn(BaseModel):
    market_record_id: str
    asking_price_toman: int = Field(gt=0)
    price_per_m2_toman: int | None = Field(default=None, gt=0)

class TransactionIn(BaseModel):
    market_record_id: str
    transaction_month: str
    final_price_toman: int = Field(gt=0)
    price_per_m2_toman: int | None = Field(default=None, gt=0)

class LoginIn(BaseModel):
    username: str | None = Field(default=None, min_length=3, max_length=254)
    email: str | None = Field(default=None, min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)

    @model_validator(mode='after')
    def login_identifier(self):
        if not (self.username or self.email or '').strip():
            raise ValueError('نام کاربری را وارد کنید.')
        return self

@app.get("/health", tags=["system"])
def health():
    with pool.connection() as conn:
        conn.execute("SELECT 1").fetchone()
    return {"status": "ok", "service": "evaz-property-index-api", "database": "ok"}

@app.post("/api/auth/login", tags=["auth"])
def login(payload: LoginIn, request: Request):
    limit_request(request,"admin-login-ip",40,900)
    identifier = (payload.username or payload.email).lower().strip()
    limit_request(request,"admin-login-account",10,900,identifier)
    with pool.connection() as conn:
        # Email remains a compatibility path for existing owners until they set
        # a username. New accounts need no email address.
        user = conn.execute("""SELECT id,username,email,password_hash,role,session_version FROM app.users
            WHERE is_active=true AND (lower(username)=%s OR (username IS NULL AND lower(email)=%s))""",
            (identifier,identifier)).fetchone()
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(status_code=401, detail="نام کاربری یا رمز عبور نادرست است.")
    return {"access_token": create_token(str(user["id"]), user["role"], user["password_hash"], user.get('session_version',0)), "token_type": "bearer", "role": user["role"]}

@admin.post('/logout')
def logout_admin(user=Depends(require_roles('owner','admin','data_entry','analyst','editor','viewer'))):
    with pool.connection() as conn:
        conn.execute('UPDATE app.users SET session_version=session_version+1 WHERE id=%s',(user['sub'],));conn.commit()
    return {'ok':True}

@public.get("/indices")
def public_indices(): return {"items": [], "message": "Published indices will appear here."}




@public.get("/price-series")
def public_price_series():
    with pool.connection() as conn:
        rows = market.prices(conn, market.sheets(conn))
    return {'regions': [], 'source':'manual', 'label':'میانگین قیمت اعلامی', 'series':market.averages(rows)}


@public.get("/regional-land-prices")
def public_regional_land_prices():
    """Complete price list; chart selectors must never filter this table."""
    with pool.connection() as conn:
        tables = market.sheets(conn)
        rows = market.prices(conn, tables)
    items = []
    for segment, label in (("land_residential", "زمین مسکونی"), ("land_commercial", "زمین تجاری")):
        for region in tables[segment]:
            history = sorted((p for p in rows if p['segment'] == segment and p['region_key'] == region['region_key']), key=lambda p: p['period'])
            latest = history[-1] if history else None
            baseline = next((p for p in reversed(history[:-1]) if latest and (int(latest['period'][:4]) * 12 + int(latest['period'][5:]) - (int(p['period'][:4]) * 12 + int(p['period'][5:]))) == 2), None)
            change = round((latest['value_toman'] / baseline['value_toman'] - 1) * 100, 2) if latest and baseline and baseline['value_toman'] else None
            items.append(dict(name=region['name'], slug=region['region_key'], category=label,
                period=latest['period'] if latest else None, value_toman=latest['value_toman'] if latest else None,
                growth=change, unit='متر مربع'))
    for segment, label, unit in (
        ('house_new', 'زیربنا ویلایی', 'متر مربع'), ('apartment', 'زیربنا آپارتمان', 'متر مربع'),
        ('mehr_lower', 'مسکن مهر طبقه پایین', 'واحد'), ('mehr_upper', 'مسکن مهر طبقه بالا', 'واحد')):
        history = sorted((p for p in rows if p['segment'] == segment and p['region_key'] == 'all'), key=lambda p: p['period'])
        latest = history[-1] if history else None
        baseline = next((p for p in reversed(history[:-1]) if latest and (int(latest['period'][:4]) * 12 + int(latest['period'][5:]) - (int(p['period'][:4]) * 12 + int(p['period'][5:]))) == 2), None)
        change = round((latest['value_toman'] / baseline['value_toman'] - 1) * 100, 2) if latest and baseline and baseline['value_toman'] else None
        items.append(dict(name=label, slug=segment, category=label, period=latest['period'] if latest else None,
            value_toman=latest['value_toman'] if latest else None, growth=change, unit=unit))
    return {'items': items}


@public.get('/market-reports')
def published_reports():
    with pool.connection() as conn:
        rows = conn.execute("SELECT period,title,body FROM app.market_reports ORDER BY period DESC").fetchall()
    return {'items':rows}


@public.get("/transactions")
def public_transactions():
    with pool.connection() as conn:
        rows = conn.execute("SELECT transaction_month, final_price_toman, price_per_m2_toman FROM app.transactions WHERE is_public=true ORDER BY transaction_month DESC LIMIT 100").fetchall()
    return {"items": [dict(r) for r in rows]}

@public.get("/listings")
def public_listings():
    with pool.connection() as conn:
        rows = conn.execute("SELECT l.id,l.asking_price_toman,l.price_per_m2_toman,l.published_at FROM app.listings l JOIN app.market_records m ON m.id=l.market_record_id JOIN app.properties p ON p.id=m.property_id WHERE l.is_public=true AND l.status='published' AND p.status='آگهی فروش' ORDER BY l.published_at DESC NULLS LAST LIMIT 100").fetchall()
    return {"items": [dict(r) for r in rows]}

@admin.post("/properties")
def create_property(payload: PropertyIn, user=Depends(require_roles("owner","admin","data_entry"))):
    with pool.connection() as conn:
        try:
            row = conn.execute("INSERT INTO app.properties(public_code,property_type_id,area_m2,building_area_m2,floor,build_year) VALUES (%s,%s,%s,%s,%s,%s) RETURNING id,public_code", (allocate_code(conn),payload.property_type_id,payload.area_m2,payload.building_area_m2,payload.floor,payload.build_year)).fetchone()
            conn.commit()
        except Exception as exc:
            conn.rollback(); raise HTTPException(400, "Property could not be created") from exc
    return dict(row)

@admin.get("/reference")
def admin_reference(user=Depends(require_roles("owner","admin","data_entry","analyst","editor","viewer"))):
    with pool.connection() as conn:
        types = conn.execute("SELECT id,code,name,category FROM app.property_types ORDER BY name").fetchall()
        regions = conn.execute("SELECT id,name,slug, (slug ~ '^R-(0[1-9]|1[0-7]|2[1-9])$') AS land_price_eligible FROM app.regions" + market.ORDER).fetchall()
    return {"property_types": [dict(r) for r in types], "regions": [dict(r) for r in regions]}

class RegionIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)


def _region_name_key(name: str) -> str:
    folded = normalize("NFKC", name).translate(str.maketrans({"ي": "ی", "ك": "ک", "\u200c": " "}))
    return " ".join(folded.split()).casefold()


@admin.post("/regions", status_code=201)
def create_region(payload: RegionIn, user=Depends(require_roles("owner", "admin"))):
    name = " ".join(payload.name.split())
    key = _region_name_key(name)
    if not key or any(ord(char) < 32 for char in name):
        raise HTTPException(400, "نام معتبر منطقه را وارد کنید.")
    with pool.connection() as conn, conn.transaction():
        conn.execute("LOCK TABLE app.regions IN SHARE ROW EXCLUSIVE MODE")
        existing = conn.execute("SELECT name,slug FROM app.regions").fetchall()
        next_number = max((int(row['slug'][2:]) for row in existing if row['slug'].startswith('R-')
                           and row['slug'][2:].isascii() and row['slug'][2:].isdigit()), default=0)+1
        slug = f'R-{next_number:02d}'
        if any(_region_name_key(region["name"]) == key for region in existing):
            raise HTTPException(409, "این منطقه قبلاً ثبت شده است.")
        row = conn.execute("""
            INSERT INTO app.regions (name, slug, is_public) VALUES (%s, %s, true)
            ON CONFLICT (slug) DO NOTHING RETURNING id, name, slug
        """, (name, slug)).fetchone()
        if row is None:
            raise HTTPException(409, "این منطقه قبلاً ثبت شده است.")
    return dict(row)


@admin.post("/listings")
def create_listing(payload: ListingIn, user=Depends(require_roles("owner","admin","data_entry"))):
    with pool.connection() as conn:
        row = conn.execute("INSERT INTO app.listings(market_record_id,asking_price_toman,price_per_m2_toman) VALUES (%s,%s,%s) RETURNING id", (payload.market_record_id,payload.asking_price_toman,payload.price_per_m2_toman)).fetchone(); conn.commit()
    return dict(row)

@admin.post("/transactions")
def create_transaction(payload: TransactionIn, user=Depends(require_roles("owner","admin","data_entry"))):
    with pool.connection() as conn:
        row = conn.execute("INSERT INTO app.transactions(market_record_id,transaction_month,final_price_toman,price_per_m2_toman) VALUES (%s,%s,%s,%s) RETURNING id", (payload.market_record_id,payload.transaction_month,payload.final_price_toman,payload.price_per_m2_toman)).fetchone(); conn.commit()
    return dict(row)

@admin.get("/me")
def admin_me(user=Depends(require_roles("owner","admin","data_entry","analyst","editor","viewer"))): return user

class DirectPropertyIn(BaseModel):
    source_submission_id:UUID|None=None
    expected_submission_revision:int|None=Field(default=None,ge=0)
    code_reservation_id: UUID | None = None
    public_code: str | None = Field(default=None, min_length=1, max_length=80)
    property_type_id: str
    region_id: str
    neighborhood: str | None = None
    address: str | None = None
    area_m2: float | None = Field(default=None, gt=0)
    building_area_m2: float | None = Field(default=None, gt=0)
    commercial_area_m2: float | None = Field(default=None, gt=0)
    usage_type: str | None = None
    status: str
    asking_price_toman: int | None = Field(default=None, gt=0)
    registration_month: str | None = None
    notes: str | None = None
    street_width: float | None = Field(default=None, gt=0)
    street_frontage_m: float | None = Field(default=None, gt=0)
    mehr_block: str | None = None
    mehr_floor: int | None = None
    mehr_unit: str | None = None
    national_phase: str | None = None
    national_block: str | None = None
    national_level: str | None = None
    national_stage: str | None = None
    national_notes: str | None = None
    build_year: int | None = None
    bedrooms: int | None = Field(default=None, ge=0)
    sale_date: str | None = None
    sale_price_toman: int | None = Field(default=None, gt=0)
    sale_notes: str | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    land_length_m: float | None = Field(default=None, gt=0)
    land_width_m: float | None = Field(default=None, gt=0)
    land_frontage_type: Literal['تک بر', 'دو بر', 'دو کله', 'سه بر'] | None = None
    mehr_section: str | None = None
    mehr_level: str | None = None
    house_condition: str | None = None
    floor_count: int | None = Field(default=None, gt=0)
    cover_photo_url: str | None = Field(default=None, max_length=2048)
    media: list[MediaItem] = Field(default_factory=list,max_length=14)

def check_cover_photo(url: str | None):
    if url and (urlsplit(url).scheme != 'https' or not urlsplit(url).netloc or any(c.isspace() for c in url)):
        raise HTTPException(422, 'آدرس عکس باید یک لینک امن https باشد')

def check_national(payload: DirectPropertyIn):
    if payload.national_phase and payload.national_phase not in ('1','2','3','4','5'):
        raise HTTPException(422,'فاز مسکن ملی معتبر نیست')
    if payload.national_block and not payload.national_block.isdecimal():
        raise HTTPException(422,'شمارهٔ بلوک مسکن ملی باید عدد باشد')
    if payload.national_level and payload.national_level not in ('بالا','پایین','نامشخص'):
        raise HTTPException(422,'طبقهٔ مسکن ملی معتبر نیست')
    if payload.national_stage and payload.national_stage not in NATIONAL_STAGES:
        raise HTTPException(422,'مرحلهٔ ساخت مسکن ملی معتبر نیست')

@public.get('/property-cards')
def public_property_cards(offset:int=Query(default=0,ge=0,le=2000000000),limit:int=Query(default=24,ge=1,le=100),featured:bool=False):
    if featured:
        return public_page('featured_at IS NOT NULL',(),offset,limit,order=FEATURED_ORDER)
    return public_page('true',(),offset,limit)

@public.get('/map-listings')
def map_listings(offset:int=Query(default=0,ge=0,le=2000000000),limit:int=Query(default=200,ge=1,le=200),kind:str=Query(default='all',pattern='^(all|land|house)$')):
    where="latitude IS NOT NULL AND longitude IS NOT NULL AND property_code NOT IN ('shop','commercial','urban_garden','national_housing') AND property_type !~ 'مغازه|باغ شهری|مسکن ملی'"
    params=()
    if kind=='land':
        where+=" AND (property_code=ANY(%s) OR property_type ~ 'زمین')"
        params=(['land','raw_land','commercial_land','residential_land'],)
    elif kind=='house':
        where+=" AND (property_code=ANY(%s) OR property_type ~ 'خانه|ویلایی|آپارتمان|مسکن')"
        params=(['villa','villa_house','apartment','mehr_housing','national_housing','house'],)
    return public_page(where,params,offset,limit)

@admin.post("/properties/direct")
def create_direct_property(payload: DirectPropertyIn, user=Depends(require_roles("owner","admin","data_entry"))):
    check_cover_photo(payload.cover_photo_url)
    check_national(payload)
    with pool.connection() as media_conn:
        media_kind=media_conn.execute("SELECT code FROM app.property_types WHERE id=%s",(payload.property_type_id,)).fetchone()
    if media_kind and media_kind['code']=='national_housing':
        payload.latitude=payload.longitude=None
    validate_media(payload.media,user,bool(media_kind and media_kind["code"] in ("villa_house","villa","apartment","mehr_housing","national_housing")))
    if (payload.latitude is None) != (payload.longitude is None):
        raise HTTPException(422, "عرض و طول جغرافیایی باید با هم وارد شوند")
    if payload.status != "آگهی فروش":
        raise HTTPException(422, "وضعیت ملک معتبر نیست")
    if not payload.asking_price_toman:
        raise HTTPException(422, "قیمت پیشنهادی برای آگهی لازم است")
    try:
        with pool.connection() as conn:
            with conn.transaction():
                source=None
                if payload.source_submission_id:
                    source=conn.execute('SELECT status,details,approved_property_code FROM app.property_submissions WHERE id=%s FOR UPDATE',(payload.source_submission_id,)).fetchone()
                    if not source:raise HTTPException(404,'درخواست پیدا نشد')
                    if source['status']=='approved':
                        return {'public_code':source['approved_property_code'],'submission_approved':True,'status':payload.status}
                    if source['status']!='pending' or payload.expected_submission_revision is None or (source['details'] or {}).get('_revision',0)!=payload.expected_submission_revision:
                        raise HTTPException(409,'درخواست تغییر کرده است؛ دوباره آخرین نسخه را از فهرست درخواست‌ها باز کنید.')
                assigned_code,reservation,previous=creation_code(conn,payload,user)
                if previous:return previous
                kind = conn.execute("SELECT id FROM app.property_types WHERE id=%s", (payload.property_type_id,)).fetchone()
                region = conn.execute("SELECT id,name FROM app.regions WHERE id=%s", (payload.region_id,)).fetchone()
                if not kind or not region:
                    raise HTTPException(422, "نوع ملک یا منطقه معتبر نیست")
                if payload.mehr_section and payload.mehr_section not in ("محلی", "فرهنگیان"):
                    raise HTTPException(422, "بخش مسکن مهر معتبر نیست")
                if payload.mehr_level and payload.mehr_level not in ("بالا", "پایین"):
                    raise HTTPException(422, "طبقهٔ مسکن مهر معتبر نیست")
                if payload.house_condition and payload.house_condition not in HOUSE_CONDITIONS:
                    raise HTTPException(422, "وضعیت ساختمان معتبر نیست")
                row = conn.execute("""INSERT INTO app.properties
                  (public_code,property_type_id,region_id,general_area,private_address,area_m2,
                   building_area_m2,commercial_area_m2,usage_type,status,public_notes,
                   street_width,street_frontage_m,mehr_block,floor,mehr_unit,national_phase,national_block,national_level,
                   national_stage,national_notes,build_year,bedrooms,registration_month,latitude,longitude,
                   land_length_m,land_width_m,mehr_section,mehr_level,house_condition,floor_count,cover_photo_url)
                   VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)
                   RETURNING id,public_code""",
                  (assigned_code,payload.property_type_id,payload.region_id,
                   payload.neighborhood,payload.address,payload.area_m2,payload.building_area_m2,
                   payload.commercial_area_m2,payload.usage_type,payload.status,payload.notes,
                   payload.street_width,payload.street_frontage_m,payload.mehr_block,payload.mehr_floor,
                   payload.mehr_unit,payload.national_phase,payload.national_block,payload.national_level,payload.national_stage,payload.national_notes,
                   payload.build_year,payload.bedrooms,payload.registration_month,payload.latitude,payload.longitude,
                   payload.land_length_m,payload.land_width_m,payload.mehr_section,payload.mehr_level,
                   payload.house_condition,payload.floor_count,payload.cover_photo_url)).fetchone()
                conn.execute('UPDATE app.properties SET media=%s,cover_photo_url=COALESCE(%s,cover_photo_url) WHERE id=%s',(Jsonb([x.model_dump() for x in payload.media]),next((x.url for x in payload.media if x.kind=='image'),None),row['id']))
                frontage = payload.land_frontage_type if 'land_frontage_type' in payload.model_fields_set else ((source['details'] or {}).get('land_frontage_type') if source else None)
                if frontage is not None:
                    conn.execute('UPDATE app.properties SET land_frontage_type=%s WHERE id=%s',(frontage,row['id']))
                record = conn.execute("""INSERT INTO app.market_records
                  (property_id,record_month,property_type_id,region_id,region_name_snapshot,status,is_public)
                  VALUES (%s,CURRENT_DATE,%s,%s,%s,'verified',true) RETURNING id""",
                  (row['id'],payload.property_type_id,payload.region_id,region['name'])).fetchone()
                conn.execute("""INSERT INTO app.listings(market_record_id,asking_price_toman,status,is_public,published_at)
                  VALUES (%s,%s,'published',true,now())""",(record['id'],payload.asking_price_toman))
                conn.execute("INSERT INTO app.audit_logs(user_id,action,entity_type,entity_id) VALUES (%s,'create','property',%s)",
                             (user['sub'],row['id']))
                finish_reservation(conn,reservation,row['id'])
                if source:
                    conn.execute("UPDATE app.property_submissions SET status='approved',approved_property_code=%s,reviewed_at=now(),reviewed_by=%s WHERE id=%s",(row['public_code'],user['sub'],payload.source_submission_id))
                    conn.execute("INSERT INTO app.audit_logs(user_id,action,entity_type,entity_id) VALUES (%s,'approved','seller_submission',%s)",(user['sub'],payload.source_submission_id))
        return {"id":str(row['id']),"public_code":row['public_code'],"status":payload.status,"submission_approved":bool(source)}
    except HTTPException:
        raise
    except CheckViolation as exc:
        if exc.diag.constraint_name=='media_cleanup_reference_guard':raise
        raise HTTPException(400,'ثبت ملک انجام نشد؛ اطلاعات را بررسی کنید') from exc
    except Exception as exc:
        if getattr(exc, 'sqlstate', None) == '23505':
            raise HTTPException(409, "این کد ملک قبلاً ثبت شده است") from exc
        raise HTTPException(400, "ثبت ملک انجام نشد؛ اطلاعات را بررسی کنید") from exc

@admin.put('/properties/{public_code}/direct')
def update_direct_property(public_code: str, payload: DirectPropertyIn,
                           user=Depends(require_roles('owner','admin','data_entry'))):
    check_cover_photo(payload.cover_photo_url)
    check_national(payload)
    with pool.connection() as media_conn:
        media_kind=media_conn.execute("SELECT code FROM app.property_types WHERE id=%s",(payload.property_type_id,)).fetchone()
    if media_kind and media_kind['code']=='national_housing':
        payload.latitude=payload.longitude=None
    validate_media(payload.media,user,bool(media_kind and media_kind["code"] in ("villa_house","villa","apartment","mehr_housing","national_housing")))
    if payload.public_code is not None and payload.public_code != public_code:
        raise HTTPException(422, 'کد ملک را نمی‌توان تغییر داد')
    if payload.status != 'آگهی فروش' or not payload.asking_price_toman:
        raise HTTPException(422, 'قیمت پیشنهادی آگهی معتبر نیست')
    if (payload.latitude is None) != (payload.longitude is None):
        raise HTTPException(422, 'عرض و طول جغرافیایی باید با هم وارد شوند')
    if payload.mehr_section and payload.mehr_section not in ('محلی','فرهنگیان'):
        raise HTTPException(422, 'بخش مسکن مهر معتبر نیست')
    if payload.mehr_level and payload.mehr_level not in ('بالا','پایین'):
        raise HTTPException(422, 'طبقهٔ مسکن مهر معتبر نیست')
    if payload.house_condition and payload.house_condition not in HOUSE_CONDITIONS:
        raise HTTPException(422, 'وضعیت ساختمان معتبر نیست')
    with pool.connection() as conn:
        with conn.transaction():
            row = conn.execute("SELECT id,status FROM app.properties p WHERE public_code=%s AND to_jsonb(p)->>'deleted_at' IS NULL FOR UPDATE", (public_code,)).fetchone()
            if not row:
                raise HTTPException(404, 'ملک پیدا نشد')
            if row['status'] not in ('آگهی فروش','غیرفعال'):
                raise HTTPException(409, 'مشخصات معاملهٔ ثبت‌شده از این بخش قابل ویرایش نیست')
            kind = conn.execute('SELECT id FROM app.property_types WHERE id=%s', (payload.property_type_id,)).fetchone()
            region = conn.execute('SELECT id,name FROM app.regions WHERE id=%s', (payload.region_id,)).fetchone()
            if not kind or not region:
                raise HTTPException(422, 'نوع ملک یا منطقه معتبر نیست')
            listing = conn.execute('''SELECT l.id,l.asking_price_toman FROM app.listings l
                JOIN app.market_records m ON m.id=l.market_record_id
                WHERE m.property_id=%s ORDER BY l.published_at DESC NULLS LAST LIMIT 1 FOR UPDATE OF l''', (row['id'],)).fetchone()
            if not listing:
                raise HTTPException(409, 'آگهی این ملک پیدا نشد')
            before = {'status':row['status'],'asking_price_toman':listing['asking_price_toman']}
            conn.execute('''UPDATE app.properties SET property_type_id=%s,region_id=%s,general_area=%s,
                private_address=%s,area_m2=%s,building_area_m2=%s,commercial_area_m2=%s,usage_type=%s,
                public_notes=%s,street_width=%s,street_frontage_m=%s,mehr_block=%s,floor=%s,mehr_unit=%s,
                national_phase=%s,national_block=%s,national_level=%s,national_stage=%s,national_notes=%s,build_year=%s,bedrooms=%s,
                registration_month=%s,latitude=%s,longitude=%s,land_length_m=%s,land_width_m=%s,
                mehr_section=%s,mehr_level=%s,house_condition=%s,floor_count=%s,cover_photo_url=%s WHERE id=%s''',
                (payload.property_type_id,payload.region_id,payload.neighborhood,payload.address,payload.area_m2,
                 payload.building_area_m2,payload.commercial_area_m2,payload.usage_type,payload.notes,
                 payload.street_width,payload.street_frontage_m,payload.mehr_block,payload.mehr_floor,
                 payload.mehr_unit,payload.national_phase,payload.national_block,payload.national_level,payload.national_stage,payload.national_notes,
                 payload.build_year,payload.bedrooms,payload.registration_month,payload.latitude,payload.longitude,
                 payload.land_length_m,payload.land_width_m,payload.mehr_section,payload.mehr_level,
                 payload.house_condition,payload.floor_count,payload.cover_photo_url,row['id']))
            conn.execute('UPDATE app.properties SET media=%s,cover_photo_url=COALESCE(%s,cover_photo_url) WHERE id=%s',(Jsonb([x.model_dump() for x in payload.media]),next((x.url for x in payload.media if x.kind=='image'),None),row['id']))
            if 'land_frontage_type' in payload.model_fields_set:
                conn.execute('UPDATE app.properties SET land_frontage_type=%s WHERE id=%s',(payload.land_frontage_type,row['id']))
            conn.execute('''UPDATE app.market_records SET property_type_id=%s,region_id=%s,region_name_snapshot=%s
                WHERE property_id=%s''', (payload.property_type_id,payload.region_id,region['name'],row['id']))
            if listing['asking_price_toman'] != payload.asking_price_toman:
                conn.execute('''INSERT INTO app.listing_price_history
                  (listing_id,old_price_toman,new_price_toman,changed_by,reason)
                  VALUES (%s,%s,%s,%s,%s)''',
                  (listing['id'],listing['asking_price_toman'],payload.asking_price_toman,user['sub'],'ویرایش آگهی'))
                conn.execute('UPDATE app.listings SET asking_price_toman=%s WHERE id=%s',
                             (payload.asking_price_toman,listing['id']))
            conn.execute('''INSERT INTO app.audit_logs(user_id,action,entity_type,entity_id,before_data)
                VALUES (%s,'update','property',%s,%s)''',(user['sub'],row['id'],json.dumps(before)))
    return {'public_code':public_code,'status':row['status']}

@admin.put('/properties/{public_code}/visibility')
def set_property_visibility(public_code: str, active: bool,
                            user=Depends(require_roles('owner','admin','data_entry'))):
    with pool.connection() as conn:
        with conn.transaction():
            row = conn.execute("SELECT id,status FROM app.properties p WHERE public_code=%s AND to_jsonb(p)->>'deleted_at' IS NULL FOR UPDATE", (public_code,)).fetchone()
            if not row:
                raise HTTPException(404, 'ملک پیدا نشد')
            if row['status'] not in ('آگهی فروش','غیرفعال'):
                raise HTTPException(409, 'آگهی ملک فروخته‌شده قابل تغییر نیست')
            listing = conn.execute('''SELECT l.id FROM app.listings l JOIN app.market_records m
                ON m.id=l.market_record_id WHERE m.property_id=%s
                ORDER BY l.published_at DESC NULLS LAST LIMIT 1 FOR UPDATE OF l''', (row['id'],)).fetchone()
            if not listing:
                raise HTTPException(409, 'آگهی ملک پیدا نشد')
            new_status = 'آگهی فروش' if active else 'غیرفعال'
            conn.execute('UPDATE app.properties SET status=%s WHERE id=%s',(new_status,row['id']))
            conn.execute('''UPDATE app.listings SET status=%s,is_public=%s,
                closed_at=CASE WHEN %s THEN NULL ELSE now() END,
                published_at=CASE WHEN %s THEN now() ELSE published_at END WHERE id=%s''',
                ('published' if active else 'closed',active,active,active,listing['id']))
            conn.execute('''INSERT INTO app.audit_logs(user_id,action,entity_type,entity_id)
                VALUES (%s,%s,'property',%s)''',(user['sub'],'reactivate' if active else 'deactivate',row['id']))
    return {'public_code':public_code,'status':new_status}

@admin.delete('/properties/{public_code}')
def delete_property_listing(public_code: str, user=Depends(require_roles('owner','admin'))):
    try:
        with pool.connection() as conn:
            with conn.transaction():
                row = conn.execute("""UPDATE app.properties SET deleted_at=now(),
                    status=CASE WHEN status='آگهی فروش' THEN 'غیرفعال' ELSE status END
                    WHERE public_code=%s AND deleted_at IS NULL RETURNING id""",(public_code,)).fetchone()
                if not row:
                    return {'ok': True}
                conn.execute("""UPDATE app.listings SET status='closed',is_public=false,closed_at=COALESCE(closed_at,now())
                    WHERE market_record_id IN (SELECT id FROM app.market_records WHERE property_id=%s)
                    AND (status='published' OR is_public)""",(row['id'],))
                conn.execute("""INSERT INTO app.audit_logs(user_id,action,entity_type,entity_id)
                    VALUES (%s,'delete_listing','property',%s)""",(user['sub'],row['id']))
    except UndefinedColumn as exc:
        if exc.diag.column_name not in (None, 'deleted_at'):
            raise
        raise HTTPException(503, 'برای حذف آگهی، تغییر دیتابیس 0029 باید روی سرور اجرا شود.') from exc
    return {'ok': True}


class PriceRangeIn(BaseModel):
    region_id: str
    property_type_id: str
    period: str = Field(min_length=5, max_length=20)
    low_price_toman: int = Field(gt=0)
    high_price_toman: int = Field(gt=0)

class SaleIn(BaseModel):
    sale_date: str = Field(pattern=r'^[0-9]{4}/(0[1-9]|1[0-2])/(0[1-9]|[12][0-9]|3[01])$')
    sale_price_toman: int = Field(gt=0)
    notes: str | None = None

@admin.put('/properties/{public_code}/sell')
def sell_property(public_code: str, payload: SaleIn, user=Depends(require_roles('owner','admin','data_entry'))):
    with pool.connection() as conn:
        with conn.transaction():
            row = conn.execute("SELECT id,status FROM app.properties p WHERE public_code=%s AND to_jsonb(p)->>'deleted_at' IS NULL FOR UPDATE", (public_code,)).fetchone()
            if not row:
                raise HTTPException(404, 'ملک پیدا نشد')
            if row['status'] != 'آگهی فروش':
                raise HTTPException(409, 'فقط آگهی فعال را می‌توان معامله‌شده ثبت کرد')
            listing = conn.execute("""UPDATE app.listings SET status='closed',is_public=false,closed_at=now()
              WHERE market_record_id IN (SELECT id FROM app.market_records WHERE property_id=%s)
                AND status='published' RETURNING id""", (row['id'],)).fetchone()
            if not listing:
                raise HTTPException(409, 'آگهی فعال برای این ملک پیدا نشد')
            conn.execute("UPDATE app.properties SET status='فروخته شده' WHERE id=%s", (row['id'],))
            conn.execute("""INSERT INTO app.property_sales(property_id,sale_date,sale_price_toman,notes)
              VALUES (%s,%s,%s,%s)""", (row['id'],payload.sale_date,payload.sale_price_toman,payload.notes))
            conn.execute("""INSERT INTO app.audit_logs(user_id,action,entity_type,entity_id)
              VALUES (%s,'sell','property',%s)""", (user['sub'],row['id']))
    return {'public_code': public_code, 'status': 'فروخته شده'}

class PriceColumn(BaseModel):
    sheet: Literal['land_residential','land_commercial','building','mehr']
    period: str = Field(pattern=r'^[0-9]{4}/(0[1-9]|1[0-2])$')
    values: dict[str, int] = Field(min_length=1,max_length=30)
    previous: dict[str, int] = Field(max_length=30)


@admin.post('/index-prices')
def save_prices(payload: PriceColumn, user=Depends(require_roles('owner','admin'))):
    if payload.period < '1405/06' or any(not 0 < v <= 9000000000000000 for v in payload.values.values()):
        raise HTTPException(422,'ماه یا مبلغ نامعتبر است')
    with pool.connection() as conn, conn.transaction():
        conn.execute("LOCK TABLE app.price_sheet_state IN SHARE ROW EXCLUSIVE MODE")
        rows = market.sheets(conn)[payload.sheet]
        keys = {(r['region_key'] if r['region_key']!='all' else r['segment']):r for r in rows}
        if not payload.values.keys() <= keys.keys():
            raise HTTPException(422,'ردیف نامعتبر است')
        current = conn.execute("""SELECT segment,region_key,value_toman FROM app.monthly_price_estimates
            WHERE period=%s""",(payload.period,)).fetchall()
        before = {k:p['value_toman'] for k,r in keys.items() for p in current
                  if (r['segment'],r['region_key'])==(p['segment'],p['region_key'])}
        if before != payload.previous:
            raise HTTPException(409,'قیمت‌ها تغییر کرده‌اند. صفحه را تازه‌سازی کنید.')
        first = conn.execute("""INSERT INTO app.price_sheet_state(sheet) VALUES (%s)
            ON CONFLICT DO NOTHING RETURNING sheet""",(payload.sheet,)).fetchone()
        if not before.keys() <= payload.values.keys() or (not first and payload.values.keys()!=keys.keys()):
            raise HTTPException(422,'همهٔ قیمت‌های این ستون را تکمیل کنید')
        for k, value in payload.values.items():
            if before.get(k)==value:
                continue
            r = keys[k]
            row = conn.execute("""INSERT INTO app.monthly_price_estimates(period,segment,region_key,value_toman)
                VALUES (%s,%s,%s,%s) ON CONFLICT(period,segment,region_key)
                DO UPDATE SET value_toman=EXCLUDED.value_toman,updated_at=now() RETURNING id""",
                (payload.period,r['segment'],r['region_key'],value)).fetchone()
            conn.execute("""INSERT INTO app.audit_logs(user_id,action,entity_type,entity_id)
              VALUES (%s,'save_estimate','monthly_price_estimate',%s)""",(user['sub'],row['id']))
    return {'saved':True}


@admin.get('/index-prices')
@admin.get('/monthly-estimates', include_in_schema=False)
def list_estimates(user=Depends(require_roles('owner','admin'))):
    with pool.connection() as conn:
        tables = market.sheets(conn)
        rows = market.prices(conn,tables)
        saved = conn.execute("SELECT sheet FROM app.price_sheet_state").fetchall()
        legacy = conn.execute("""SELECT period,value_toman FROM app.monthly_price_estimates
            WHERE segment='land_commercial' AND region_key='R-01' ORDER BY period""").fetchall()
    return dict(items=rows,tables=tables,saved=[r['sheet'] for r in saved],legacy=legacy)


class MarketReport(BaseModel):
    period: str = Field(pattern=r'^[0-9]{4}/(0[1-9]|1[0-2])$')
    title: str = Field(min_length=1,max_length=160)
    body: str = Field(min_length=1,max_length=30000)


@admin.post('/market-reports')
def publish_report(payload: MarketReport, user=Depends(require_roles('owner','admin'))):
    if payload.period < '1405/06' or not payload.title.strip() or not payload.body.strip():
        raise HTTPException(422,'ماه، عنوان و متن گزارش لازم است')
    with pool.connection() as conn:
        conn.execute("""INSERT INTO app.market_reports(period,title,body) VALUES (%s,%s,%s)
          ON CONFLICT(period) DO UPDATE SET title=EXCLUDED.title,body=EXCLUDED.body,updated_at=now()""",
          (payload.period,payload.title.strip(),payload.body.strip()))
    return {'published':True}


class PropertyLocationIn(BaseModel):
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

@admin.put("/properties/{public_code}/location")
def update_property_location(public_code: str, payload: PropertyLocationIn,
                             user=Depends(require_roles("owner","admin","data_entry"))):
    if (payload.latitude is None) != (payload.longitude is None):
        raise HTTPException(422, "عرض و طول جغرافیایی باید با هم وارد شوند")
    with pool.connection() as conn:
        with conn.transaction():
            row = conn.execute("""UPDATE app.properties SET latitude=%s, longitude=%s
                                  WHERE public_code=%s AND to_jsonb(properties)->>'deleted_at' IS NULL
                                  AND property_type_id NOT IN (SELECT id FROM app.property_types WHERE code='national_housing')
                                  RETURNING id,public_code""",
                               (payload.latitude,payload.longitude,public_code)).fetchone()
            if not row:
                raise HTTPException(404,"ملک پیدا نشد")
            conn.execute("""INSERT INTO app.audit_logs(user_id,action,entity_type,entity_id)
                            VALUES (%s,'update_location','property',%s)""",
                         (user['sub'],row['id']))
    return {"public_code":row['public_code'],"latitude":payload.latitude,"longitude":payload.longitude}

@admin.post("/price-ranges")
def save_price_range(payload: PriceRangeIn, user=Depends(require_roles("owner","admin"))):
    if payload.high_price_toman < payload.low_price_toman:
        raise HTTPException(422,"حد بالا باید از حد پایین بیشتر باشد")
    with pool.connection() as conn:
        row=conn.execute("""INSERT INTO app.manual_price_ranges(region_id,property_type_id,period,low_price_toman,high_price_toman)
           VALUES (%s,%s,%s,%s,%s) ON CONFLICT(region_id,property_type_id,period) DO UPDATE SET
           low_price_toman=EXCLUDED.low_price_toman,high_price_toman=EXCLUDED.high_price_toman RETURNING id""",
           (payload.region_id,payload.property_type_id,payload.period,payload.low_price_toman,payload.high_price_toman)).fetchone()
        conn.commit()
    return {"id":str(row['id'])}

@admin.post("/properties/{public_code}/sample-photo")
def advance_property_sample(public_code: str, user=Depends(require_roles("owner", "admin", "data_entry"))):
    try:
        with pool.connection() as conn:
            row = conn.execute("""
                UPDATE app.properties p
                SET sample_photo_index = mod(sample_photo_index + 1, 60)
                FROM app.property_types t
                WHERE p.property_type_id = t.id AND p.public_code = %s
                  AND t.code IN ('raw_land','land','residential_land','commercial_land',
                                 'villa_house','villa','house','apartment','mehr_housing','national_housing','urban_garden')
                  AND NULLIF(p.cover_photo_url, '') IS NULL
                  AND NOT EXISTS (
                     SELECT 1 FROM jsonb_array_elements(COALESCE(p.media, '[]'::jsonb)) photo
                     WHERE photo->>'kind' = 'image'
                  )
                RETURNING p.sample_photo_index
            """, (public_code,)).fetchone()
            if row is None:
                raise HTTPException(409, "تغییر تصویر نمونه برای این ملک در دسترس نیست.")
            conn.commit()
    except UndefinedColumn as exc:
        raise HTTPException(503, "به‌روزرسانی پایگاه دادهٔ تصویر نمونه هنوز انجام نشده است.") from exc
    return dict(row)


class FeaturedPropertyIn(BaseModel):
    enabled: bool
    position: int | None = Field(default=None, ge=1)


def update_featured_order(conn, public_code, payload):
    # Serialize updates to the shared homepage order across admin sessions.
    conn.execute("SELECT pg_advisory_xact_lock(23187, 492)")
    if payload.position is None:
        return conn.execute("""UPDATE app.properties SET
            featured_position = CASE WHEN NOT %s THEN NULL
                WHEN featured_at IS NOT NULL THEN featured_position
                ELSE COALESCE((SELECT min(featured_position) FROM app.properties WHERE featured_at IS NOT NULL), 0)-1
            END,
            featured_at = CASE WHEN %s THEN COALESCE(featured_at, clock_timestamp()) END
            WHERE public_code=%s AND to_jsonb(properties)->>'deleted_at' IS NULL AND (NOT %s OR status='آگهی فروش')
            RETURNING featured_at""",(payload.enabled,payload.enabled,public_code,payload.enabled)).fetchone()

    ordered=conn.execute("SELECT public_code, featured_at FROM ("+PUBLIC_SELECT+
        ") AS active WHERE featured_at IS NOT NULL ORDER BY "+FEATURED_ORDER).fetchall()
    by_code={row['public_code']:row for row in ordered}
    if not payload.enabled or public_code not in by_code:
        raise HTTPException(409,'فقط ترتیب آگهی ویژهٔ فعال را می‌توان تغییر داد.')
    if payload.position>len(ordered):
        raise HTTPException(422,f'شماره باید بین ۱ و {len(ordered)} باشد.')
    codes=list(by_code)
    codes.remove(public_code)
    codes.insert(payload.position-1,public_code)
    conn.execute("""UPDATE app.properties p SET featured_position=ordered.position
        FROM unnest(%s::text[]) WITH ORDINALITY AS ordered(code,position)
        WHERE p.public_code=ordered.code AND p.featured_at IS NOT NULL""",(codes,))
    return {'featured_at':by_code[public_code]['featured_at'],'position':payload.position}


@admin.put('/properties/{public_code}/featured')
def set_featured_property(public_code:str,payload:FeaturedPropertyIn,user=Depends(require_roles("owner","admin","data_entry"))):
    try:
        with pool.connection() as conn:
            row=update_featured_order(conn,public_code,payload)
            if row is None:
                raise HTTPException(409,'فقط آگهی فعال را می‌توان ویژه کرد.')
            conn.commit()
    except UndefinedColumn as exc:
        raise HTTPException(503,'به‌روزرسانی پایگاه دادهٔ املاک ویژه هنوز انجام نشده است.') from exc
    return dict(row)


@admin.get("/properties/direct")
def list_direct_properties(
    offset:int=Query(default=0,ge=0,le=2000000000),
    limit:int=Query(default=50,ge=1,le=100),
    code:str=Query(default='',max_length=80),
    q:str=Query(default='',max_length=160),
    sort:Literal['newest','code','property','status','area','price','location','featured']='newest',
    direction:Literal['asc','desc']='desc',
    user=Depends(require_roles("owner","admin","data_entry","analyst","editor","viewer")),
):
    digits=str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','01234567890123456789')
    code=code.translate(digits).strip()
    words=_region_name_key(q.translate(digits)).split()
    ordering={
        'newest':'p.created_at',
        'code':"CASE WHEN p.public_code ~ '^[0-9]+$' THEN p.public_code::numeric END",
        'property':"t.name || ' ' || COALESCE(NULLIF(p.general_area,''),r.name,'')",
        'status':"CASE p.status WHEN 'آگهی فروش' THEN 'فعال' WHEN 'غیرفعال' THEN 'متوقف‌شده' ELSE p.status::text END",
        'area':'COALESCE(p.area_m2,p.building_area_m2,p.commercial_area_m2)',
        'price':"CASE WHEN p.status='فروخته شده' THEN s.sale_price_toman ELSE l.asking_price_toman END",
        'location':'(p.latitude IS NOT NULL AND p.longitude IS NOT NULL)',
        'featured':'feature.featured_rank',
    }[sort]
    relations="""          FROM app.properties p JOIN app.property_types t ON t.id=p.property_type_id
          LEFT JOIN app.regions r ON r.id=p.region_id
          LEFT JOIN LATERAL (SELECT l.asking_price_toman FROM app.listings l
            JOIN app.market_records m ON m.id=l.market_record_id WHERE m.property_id=p.id
            ORDER BY l.published_at DESC NULLS LAST LIMIT 1) l ON true
          LEFT JOIN app.property_sales s ON s.property_id=p.id
"""
    # Rank all public featured listings before filtering or paginating this table.
    featured_ranks=""" LEFT JOIN (
        SELECT public_code,row_number() OVER (ORDER BY """+FEATURED_ORDER+""") AS featured_rank
        FROM ("""+PUBLIC_SELECT+""") active WHERE featured_at IS NOT NULL
    ) feature ON feature.public_code=p.public_code """
    clauses=['strpos(lower(p.public_code),lower(%s))>0', "to_jsonb(p)->>'deleted_at' IS NULL"]
    params=[code]
    if words:
        searchable="""lower(translate(concat_ws(' ',p.public_code,t.name,r.name,p.general_area,
            p.private_address,p.public_notes,p.national_notes,p.status,p.usage_type,p.house_condition,
            p.area_m2,p.building_area_m2,p.commercial_area_m2,p.bedrooms,p.land_length_m,p.land_width_m,
            p.build_year,p.floor_count,p.street_width,p.street_frontage_m,p.registration_month,
            p.national_phase,p.national_block,p.national_level,p.national_stage,p.mehr_section,p.mehr_level,
            l.asking_price_toman,s.sale_price_toman,
            to_jsonb(p)->>'land_frontage_type',
            CASE WHEN p.latitude IS NOT NULL AND p.longitude IS NOT NULL THEN 'ثبت شده' ELSE 'بدون موقعیت' END,
            CASE p.status WHEN 'آگهی فروش' THEN 'فعال' WHEN 'غیرفعال' THEN 'متوقف شده' ELSE 'فروخته شده' END),
            'يك‌۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩','یک 01234567890123456789'))"""
        clauses.append(f"NOT EXISTS (SELECT 1 FROM unnest(%s::text[]) word WHERE strpos({searchable}, word)=0)")
        params.append(words)
    where=' WHERE '+' AND '.join(clauses)
    # Ordering fragments are fixed above; search words are literal bound values.
    order=f' ORDER BY {ordering} {direction.upper()} NULLS LAST, p.public_code {direction.upper()}, p.id DESC'
    with pool.connection() as conn:
        total=conn.execute('SELECT count(*) AS total'+relations+where,params).fetchone()['total']
        rows=conn.execute("""SELECT p.public_code,p.property_type_id,p.region_id,p.status,p.registration_month,
          p.area_m2,p.building_area_m2,p.commercial_area_m2,p.usage_type,p.general_area AS neighborhood,
          p.private_address AS address,p.public_notes AS notes,p.street_width,p.street_frontage_m,
          p.mehr_block,p.floor AS mehr_floor,p.mehr_unit,p.national_phase,p.national_block,p.national_level,p.national_stage,
          p.national_notes,p.build_year,p.bedrooms,p.land_length_m,p.land_width_m,p.mehr_section,
          to_jsonb(p)->>'land_frontage_type' AS land_frontage_type,
          to_jsonb(p)->>'featured_at' AS featured_at,feature.featured_rank,
          p.mehr_level,p.house_condition,p.floor_count,p.cover_photo_url,p.media,p.updated_at,p.latitude,p.longitude,
          COALESCE((to_jsonb(p)->>'sample_photo_index')::integer, 0) AS sample_photo_index,
          """ + SAMPLE_LAND_FRONTS_SQL + """ AS sample_land_fronts,
          (SELECT max(a.created_at) FROM app.audit_logs a WHERE a.entity_type='property' AND a.entity_id=p.id AND a.action='availability_checked') AS availability_checked_at,
          t.name AS property_type,t.code AS property_type_code,r.name AS region,
          l.asking_price_toman,s.sale_date,s.sale_price_toman
""" + relations + featured_ranks + where + order + ' LIMIT %s OFFSET %s',(*params,limit,offset)).fetchall()
    return {"items":[dict(row) for row in rows],"total":total,"offset":offset,"limit":limit}



class HomepagePromotionUpdate(BaseModel):
    title: str = Field(min_length=2, max_length=100)
    subtitle: str = Field(default="", max_length=220)
    badge: str = Field(default="ویژه", max_length=40)
    image_url: str = Field(min_length=1, max_length=600)
    cta_text: str = Field(default="مشاهده آگهی‌ها", max_length=40)
    target_page: str = "listings"
    sort_order: int = Field(default=1, ge=1, le=20)
    is_active: bool = True

    @model_validator(mode="after")
    def validate_promotion(self):
        if self.target_page not in ("listings", "map", "index", "areas", "register", "home"):
            raise ValueError("مقصد کارت معتبر نیست")
        if not (self.image_url.startswith("/") or self.image_url.startswith("https://")):
            raise ValueError("آدرس عکس باید مسیر محلی یا لینک HTTPS عمومی باشد")
        if self.image_url.startswith("//"):
            raise ValueError("آدرس عکس معتبر نیست")
        return self


def _promotion_dict(row):
    return {
        "id": row["id"], "slug": row["slug"], "title": row["title"],
        "subtitle": row["subtitle"], "badge": row["badge"],
        "image_url": row["image_url"], "cta_text": row["cta_text"],
        "target_page": row["target_page"], "sort_order": row["sort_order"],
        "is_active": row["is_active"],
    }


@public.get("/homepage-promotions")
def list_public_homepage_promotions():
    with pool.connection() as conn:
        rows = conn.execute("""SELECT id,slug,title,subtitle,badge,image_url,cta_text,target_page,sort_order,is_active
            FROM app.homepage_promotions WHERE is_active=true ORDER BY sort_order,id LIMIT 8""").fetchall()
    return {"items": [_promotion_dict(row) for row in rows]}


@admin.get("/homepage-promotions")
def list_admin_homepage_promotions(user=Depends(require_roles("owner", "admin", "editor", "data_entry"))):
    with pool.connection() as conn:
        rows = conn.execute("""SELECT id,slug,title,subtitle,badge,image_url,cta_text,target_page,sort_order,is_active
            FROM app.homepage_promotions ORDER BY sort_order,id""").fetchall()
    return {"items": [_promotion_dict(row) for row in rows]}


@admin.put("/homepage-promotions/{promotion_id}")
def update_homepage_promotion(promotion_id: int, payload: HomepagePromotionUpdate,
                              user=Depends(require_roles("owner", "admin", "editor", "data_entry"))):
    with pool.connection() as conn:
        row = conn.execute("""UPDATE app.homepage_promotions SET title=%s,subtitle=%s,badge=%s,image_url=%s,
            cta_text=%s,target_page=%s,sort_order=%s,is_active=%s,updated_at=now()
            WHERE id=%s RETURNING id,slug,title,subtitle,badge,image_url,cta_text,target_page,sort_order,is_active""",
            (payload.title.strip(), payload.subtitle.strip(), payload.badge.strip(), payload.image_url.strip(),
             payload.cta_text.strip(), payload.target_page, payload.sort_order, payload.is_active, promotion_id)).fetchone()
        if not row:
            raise HTTPException(404, "کارت تبلیغاتی پیدا نشد")
        conn.commit()
    return {"item": _promotion_dict(row), "message": "کارت صفحهٔ اصلی ذخیره شد."}

configure_agency(SellerSubmissionIn)
app.include_router(agency_router)
app.include_router(inquiry_router)
app.include_router(public); app.include_router(admin); app.include_router(seller); app.include_router(crm)

app.include_router(launch)
app.include_router(admin_accounts)
app.include_router(media_cleanup)
app.include_router(property_codes)

@app.middleware('http')
async def launch_monitor(request: Request, call_next):
    from starlette.concurrency import run_in_threadpool
    if request.method in ('POST','PUT','DELETE'):
        origin=request.headers.get('origin')
        allowed={x.strip() for x in settings.allowed_origins.split(',')}|{'https://admin.evazmelk.ir'}
        if origin and origin not in allowed:return JSONResponse({'detail':'مبدأ درخواست مجاز نیست'},status_code=403)
    try:
        response=await call_next(request)
        if response.status_code>=500:
            await run_in_threadpool(record_site_error,f'http_{response.status_code}',safe_error_path(request))
        return response
    except Exception as error:
        import logging
        logging.getLogger('evaz.errors').error('Unhandled %s at %s',type(error).__name__,safe_error_path(request))
        await run_in_threadpool(record_site_error,type(error).__name__[:100],safe_error_path(request))
        return JSONResponse({'detail':'خطای موقت سرور؛ دوباره تلاش کنید.'},status_code=500)

def record_site_error(kind,path):
    try:
        with pool.connection() as conn:
            conn.execute('INSERT INTO app.site_errors(kind,path) VALUES (%s,%s)',(kind,path));conn.commit()
    except Exception:pass

def safe_error_path(request):
    route=request.scope.get('route')
    return getattr(route,'path','/unknown')[:250]

# Dynamic sitemap and listing metadata, hosted entirely on Liara.
from .seo import router as seo_router
app.include_router(seo_router)
