import logging
import asyncio
import os
import re
import io
import base64
import threading
from datetime import datetime
from http.server import HTTPServer, BaseHTTPRequestHandler

import httpx
from dotenv import load_dotenv
from telegram import Update, InlineKeyboardButton, InlineKeyboardMarkup
from telegram.ext import (
    ApplicationBuilder,
    CommandHandler,
    MessageHandler,
    CallbackQueryHandler,
    ConversationHandler,
    filters,
    ContextTypes,
)
from PIL import Image, ImageDraw, ImageFont
import arabic_reshaper
from bidi.algorithm import get_display

# تحميل متغيرات البيئة من ملف .env
load_dotenv()

BOT_TOKEN      = os.getenv("BOT_TOKEN", "8992782803:AAFWgnxhhCmlHOSsw8kg_DWqJw7K9XCqzuk")
API_BASE_URL   = os.getenv("API_BASE_URL", "https://dormitory-api-production.up.railway.app/api").rstrip("/")
STAFF_USERNAME = os.getenv("STAFF_USERNAME", "manager")
STAFF_PASSWORD = os.getenv("STAFF_PASSWORD", "p_manager")
STAFF_TOKEN    = "" 
ADMIN_CHAT_ID  = int(os.getenv("ADMIN_CHAT_ID", "8467994207"))

CARD_WAITING_ID    = 1
CARD_WAITING_PHOTO = 2

MAINT_WAITING_ID   = 10
MAINT_WAITING_LOC  = 11
MAINT_WAITING_DESC = 12

WIFI_WAITING_ID    = 20
WIFI_WAITING_DESC  = 21

RENEWAL_WAITING_ID      = 30
RENEWAL_WAITING_ROOM    = 31
RENEWAL_WAITING_RECEIPT = 32

LOCATION_LABELS = {
    "loc_electrical": "Electrical",
    "loc_plumbing":   "Plumbing",
    "loc_ac":         "AC",
    "loc_cleaning":   "Cleaning",
    "loc_furniture":  "Furniture",
    "loc_other":      "Other",
}

LOCATION_DISPLAY = {
    "loc_electrical": "كهرباء",
    "loc_plumbing":   "سباكة",
    "loc_ac":         "تكييف",
    "loc_cleaning":   "نظافة",
    "loc_furniture":  "أثاث",
    "loc_other":      "أخرى",
}

# -------------------------------------------------------------
# إدارة عميل HTTP السريع وغير الحابس (HTTP/1.1 Connection Pool)
# -------------------------------------------------------------
_http_client: httpx.AsyncClient | None = None

def get_http_client() -> httpx.AsyncClient:
    """يعيد كائن httpx.AsyncClient موحد مع Connection Pooling نشط"""
    global _http_client
    if _http_client is None or _http_client.is_closed:
        _http_client = httpx.AsyncClient(
            base_url=API_BASE_URL,
            timeout=httpx.Timeout(30.0, connect=10.0),
            limits=httpx.Limits(max_keepalive_connections=20, max_connections=50, keepalive_expiry=60.0),
            follow_redirects=True
        )
    return _http_client

async def close_http_client(application=None):
    """إغلاق عميل HTTP بشكل نظيف عند إيقاف البوت"""
    global _http_client
    try:
        if _http_client and not _http_client.is_closed:
            await _http_client.aclose()
            logging.info("تم إغلاق عميل HTTP بنجاح")
    except Exception as e:
        logging.error(f"خطأ أثناء إغلاق عميل HTTP: {e}")
    finally:
        _http_client = None

async def refresh_token() -> bool:
    """تجديد التوكن تلقائياً بشكل غير متزامن"""
    global STAFF_TOKEN
    client = get_http_client()
    try:
        r = await client.post(
            "/auth/login",
            json={
                "username": STAFF_USERNAME,
                "password": STAFF_PASSWORD,
                "device_id": "telegram-bot-worker-server-2026",
                "device_info": {"platform": "TelegramBotWorker", "browser": "PythonWorker"}
            }
        )
        data = r.json()
        if data.get("success") and data.get("data", {}).get("token"):
            STAFF_TOKEN = data["data"]["token"]
            logging.info("تم تجديد التوكن تلقائياً بنجاح")
            return True
        logging.warning(f"فشل تجديد التوكن: {data}")
        return False
    except Exception as e:
        logging.error(f"خطأ في تجديد التوكن: {e}")
        return False

async def api_get(endpoint: str, params: dict = None) -> dict | None:
    global STAFF_TOKEN
    if not STAFF_TOKEN:
        await refresh_token()
    client = get_http_client()
    for attempt in range(2):
        try:
            headers = {"Authorization": f"Bearer {STAFF_TOKEN}"}
            r = await client.get(endpoint, headers=headers, params=params)
            if r.status_code in (401, 403) and attempt == 0:
                logging.warning(f"API GET {endpoint} returned {r.status_code}, refreshing token...")
                if await refresh_token():
                    continue
            return r.json() if r.status_code == 200 else None
        except Exception as e:
            logging.error(f"API GET error on {endpoint}: {e}")
            return None
    return None

async def api_post(endpoint: str, data: dict) -> dict | None:
    global STAFF_TOKEN
    if not STAFF_TOKEN:
        await refresh_token()
    client = get_http_client()
    for attempt in range(2):
        try:
            headers = {"Authorization": f"Bearer {STAFF_TOKEN}", "Content-Type": "application/json"}
            r = await client.post(endpoint, headers=headers, json=data)
            if r.status_code in (401, 403) and attempt == 0:
                logging.warning(f"API POST {endpoint} returned {r.status_code}, refreshing token...")
                if await refresh_token():
                    continue
            return r.json()
        except Exception as e:
            logging.error(f"API POST error on {endpoint}: {e}")
            return None
    return None

async def api_put(endpoint: str, data: dict) -> dict | None:
    """استدعاء PUT للـ API بشكل غير متزامن"""
    global STAFF_TOKEN
    if not STAFF_TOKEN:
        await refresh_token()
    client = get_http_client()
    for attempt in range(2):
        try:
            headers = {"Authorization": f"Bearer {STAFF_TOKEN}", "Content-Type": "application/json"}
            r = await client.put(endpoint, headers=headers, json=data)
            if r.status_code in (401, 403) and attempt == 0:
                logging.warning(f"API PUT {endpoint} returned {r.status_code}, refreshing token...")
                if await refresh_token():
                    continue
            return r.json()
        except Exception as e:
            logging.error(f"API PUT error on {endpoint}: {e}")
            return None
    return None

# -------------------------------------------------------------
# معالجة الأرقام والتحقق من الطلاب
# -------------------------------------------------------------
def clean_id_number(text: str) -> str:
    """تنظيف رقم الهوية أو الرقم الجامعي وتحويل أي أرقام مشرقية/فارسية واستخراج الأرقام فقط"""
    if not text:
        return ""
    char_map = {
        '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
        '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
        '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
        '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9'
    }
    converted = ''.join(char_map.get(c, c) for c in str(text))
    return re.sub(r'\D', '', converted)

def normalize_numerals(text: str) -> str:
    return clean_id_number(text)

async def verify_student(university_id: str) -> tuple[dict | None, str | None]:
    """
    البحث عن الطالب بالهوية الوطنية أو الرقم الجامعي بسرعة عالية.
    يعيد (بيانات الطالب أو None، رمز الحالة مثل 'inactive' أو 'not_found' أو None).
    """
    clean_id = clean_id_number(university_id)
    if not clean_id:
        return None, "empty_id"

    # 1. البحث السريع المباشر بالمعرف (Exact identifier index lookup)
    result = await api_get("/students", params={"identifier": clean_id, "limit": 1})
    students = result.get("data", []) if (result and result.get("success")) else []

    # 2. في حال لم توجد نتيجة بالبحث المباشر، نجري بحثاً عاماً كخيار احتياطي
    if not students:
        result = await api_get("/students", params={"search": clean_id, "limit": 20})
        students = result.get("data", []) if (result and result.get("success")) else []

    for student in students:
        nat_id  = clean_id_number(student.get("national_id", ""))
        univ_id = clean_id_number(student.get("university_id", ""))
        if nat_id == clean_id or univ_id == clean_id:
            if not student.get("is_active", True):
                logging.info(f"Student found but is_active=false: {clean_id}")
                return student, "inactive"
            return student, None

    logging.warning(f"No exact match found for: {clean_id}")
    return None, "not_found"

# -------------------------------------------------------------
# التخزين المؤقت لقالب البطاقة والخطوط والشعار لتسريع التوليد بنسبة 90%
# -------------------------------------------------------------
_BASE_CARD_TEMPLATE_MALE = None
_BASE_CARD_TEMPLATE_FEMALE = None
_FONTS = {}

CODE128_PATTERNS = [
    "11011001100", "11001101100", "11001100110", "10010011000", "10010001100",
    "10001001100", "10011001000", "10011000100", "10001100100", "11001001000",
    "11001000100", "11000100100", "10110011100", "10011011100", "10011001110",
    "10111001100", "10011101100", "10011100110", "11001110010", "11001011100",
    "11001001110", "11011100100", "11001110100", "11101101110", "11101001100",
    "11100101100", "11100100110", "11101100100", "11100110100", "11100110010",
    "11011011000", "11011000110", "11000110110", "10100011000", "10001011000",
    "10001000110", "10110001000", "10001101000", "10001100010", "11010001000",
    "11000101000", "11000100010", "10110111000", "10110001110", "10001101110",
    "10111011000", "10111000110", "10001110110", "11101110110", "11010001110",
    "11000101110", "11011101000", "11011100010", "11011101110", "11101011000",
    "11101000110", "11100010110", "11101101000", "11101100010", "11100011010",
    "11101111010", "11001000010", "11110001010", "10100110000", "10100001100",
    "10010110000", "10010000110", "10000101100", "10000100110", "10110010000",
    "10110000100", "10011010000", "10011000010", "10000110100", "10000110010",
    "11000010010", "11001010000", "11110111010", "11000010100", "10001111010",
    "10100111100", "10010111100", "10010011110", "10111100100", "10011110100",
    "10011110010", "11110100100", "11110010100", "11110010010", "11011011110",
    "11011110110", "11110110110", "10101111000", "10100011110", "10001011110",
    "10111101000", "10111100010", "11110101000", "11110100010", "10111011110",
    "10111101110", "11101011110", "11110101110", "11010000100", "11010010000",
    "11010011100", "1100011101011"
]

def generate_barcode128_image(text, height=42, module_width=2, quiet_zone=8):
    str_val = str(text or "").strip()
    if not str_val:
        return None
    checksum = 104
    bits = [CODE128_PATTERNS[104]]
    for i, char in enumerate(str_val):
        val = ord(char) - 32
        if val < 0 or val > 95:
            val = 0
        checksum += (i + 1) * val
        bits.append(CODE128_PATTERNS[val])
    checksum %= 103
    bits.append(CODE128_PATTERNS[checksum])
    bits.append(CODE128_PATTERNS[106])
    full_bits = "".join(bits)

    total_modules = len(full_bits) + quiet_zone * 2
    img_w = total_modules * module_width
    img_h = height + 16

    img = Image.new("RGB", (img_w, img_h), "#ffffff")
    draw = ImageDraw.Draw(img)

    x = quiet_zone * module_width
    for bit in full_bits:
        if bit == '1':
            draw.rectangle([x, 2, x + module_width - 1, height], fill="#000000")
        x += module_width

    draw.text((img_w // 2, height + 1), str_val, fill="#000000", anchor="mt")
    return img

def reshape_text(text):
    if not text:
        return ""
    reshaped = arabic_reshaper.reshape(str(text))
    return get_display(reshaped)

def init_card_templates():
    """تجهيز القوالب الأساسية للطلاب والطالبات والخطوط والشعار في الذاكرة لتوليد فوري للبطاقات"""
    global _BASE_CARD_TEMPLATE_MALE, _BASE_CARD_TEMPLATE_FEMALE, _FONTS
    try:
        width = 460
        height = 840

        # تحميل الخطوط مسبقاً في الذاكرة
        font_path = os.path.join(os.path.dirname(__file__), "arabic_font.ttf")
        if os.path.exists(font_path):
            _FONTS["title"]    = ImageFont.truetype(font_path, 22)
            _FONTS["subtitle"] = ImageFont.truetype(font_path, 11)
            _FONTS["name"]     = ImageFont.truetype(font_path, 26)
            _FONTS["major"]    = ImageFont.truetype(font_path, 15)
            _FONTS["label"]    = ImageFont.truetype(font_path, 15)
            _FONTS["val"]      = ImageFont.truetype(font_path, 16)
        else:
            def_f = ImageFont.load_default()
            _FONTS = {k: def_f for k in ["title", "subtitle", "name", "major", "label", "val"]}

        # تجهيز الشعار
        prescaled_logo = None
        logo_path = os.path.join(os.path.dirname(__file__), "logo.png")
        if os.path.exists(logo_path):
            try:
                logo = Image.open(logo_path).convert("RGBA")
                logo_w = 100
                ratio = logo_w / float(logo.width)
                logo_h = int(float(logo.height) * float(ratio))
                prescaled_logo = logo.resize((logo_w, logo_h), Image.Resampling.LANCZOS)
            except Exception as e:
                logging.warning(f"Error loading logo: {e}")

        def build_template(is_female: bool):
            base = Image.new("RGB", (width, height), "#0f172a")
            draw = ImageDraw.Draw(base)

            for y in range(height):
                r = int(15 + (30 - 15) * (y / height))
                g = int(23 + (41 - 23) * (y / height))
                b = int(42 + (59 - 42) * (y / height))
                draw.line([(0, y), (width, y)], fill=(r, g, b))

            glow_overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            glow_draw = ImageDraw.Draw(glow_overlay)
            glow_color = (236, 72, 153, 38) if is_female else (59, 130, 246, 35)
            glow_draw.ellipse([width - 120, -60, width + 120, 180], fill=glow_color)
            base.paste(glow_overlay, (0, 0), glow_overlay)

            draw.rounded_rectangle([12, 12, width - 12, height - 12], radius=20, outline=(255, 255, 255, 25), width=1)

            if prescaled_logo:
                base.paste(prescaled_logo, ((width - 100) // 2, 35), prescaled_logo)

            title_str = "إدارة إسكان الطالبات" if is_female else "إدارة إسكان الطلاب"
            sub_str = "FEMALE STUDENT HOUSING" if is_female else "STUDENT HOUSING ADMINISTRATION"
            title_color = "#f472b6" if is_female else "#fcd34d"

            draw.text((width // 2, 165), reshape_text(title_str), font=_FONTS["title"], fill=title_color, anchor="mm")
            draw.text((width // 2, 192), sub_str, font=_FONTS["subtitle"], fill="#94a3b8", anchor="mm")
            draw.line([(40, 210), (width - 40, 210)], fill=(255, 255, 255, 25), width=1)

            box_x1, box_y1, box_x2, box_y2 = 35, 320, width - 35, 480
            box_overlay = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            box_draw = ImageDraw.Draw(box_overlay)
            box_draw.rounded_rectangle([box_x1, box_y1, box_x2, box_y2], radius=14, fill=(0, 0, 0, 70), outline=(255, 255, 255, 15), width=1)
            base.paste(box_overlay, (0, 0), box_overlay)

            return base

        _BASE_CARD_TEMPLATE_MALE = build_template(is_female=False)
        _BASE_CARD_TEMPLATE_FEMALE = build_template(is_female=True)
        logging.info("تم تجهيز وتخزين قوالب بطاقات الطلاب والطالبات والخطوط في الذاكرة بنجاح")
    except Exception as e:
        logging.error(f"خطأ أثناء تجهيز قوالب البطاقات: {e}")

def generate_student_card_pillow(name, univ_id, building, room, check_in_date, major, level, qr_b64=None, gender="male"):
    """توليد صورة بطاقة الطالب أو الطالبة فائقة السرعة بالاعتماد على القالب المخزن مسبقاً"""
    global _BASE_CARD_TEMPLATE_MALE, _BASE_CARD_TEMPLATE_FEMALE, _FONTS

    if _BASE_CARD_TEMPLATE_MALE is None or _BASE_CARD_TEMPLATE_FEMALE is None:
        init_card_templates()

    is_female = (str(gender).lower() == "female")
    base = _BASE_CARD_TEMPLATE_FEMALE if is_female else _BASE_CARD_TEMPLATE_MALE
    if base is None:
        init_card_templates()
        base = _BASE_CARD_TEMPLATE_FEMALE if is_female else _BASE_CARD_TEMPLATE_MALE

    # نسخ القالب الأساسي بسرعة دون إعادة رسم التدرج
    img = base.copy()
    draw = ImageDraw.Draw(img)
    width, height = img.size

    # اسم الطالب/ة والتخصص
    name_color = "#f472b6" if is_female else "#fcd34d"
    draw.text((width // 2, 250), reshape_text(name), font=_FONTS["name"], fill=name_color, anchor="mm")
    major_str = f"{major} - {level}" if level else major
    draw.text((width // 2, 285), reshape_text(major_str), font=_FONTS["major"], fill="#cbd5e1", anchor="mm")

    # نصوص الحقول داخل الصندوق
    box_x1, box_y1, box_x2 = 35, 320, width - 35
    rows = [
        ("الرقم الجامعي:", str(univ_id)),
        ("المبنى / الغرفة:", f"المبنى {building} / الغرفة {room}"),
        ("تاريخ السكن:", str(check_in_date) if check_in_date else "—")
    ]

    row_y = box_y1 + 30
    for label, val in rows:
        draw.text((box_x2 - 20, row_y), reshape_text(label), font=_FONTS["label"], fill="#94a3b8", anchor="rm")
        draw.text((box_x1 + 20, row_y), reshape_text(val), font=_FONTS["val"], fill="#ffffff", anchor="lm")
        row_y += 46

    # 1. رمز الاستجابة السريعة QR Code (للكاميرات والهواتف الذكية)
    if qr_b64:
        try:
            qr_data = qr_b64.split(",")[1] if "," in qr_b64 else qr_b64
            qr_bytes = base64.b64decode(qr_data)
            qr_img = Image.open(io.BytesIO(qr_bytes)).convert("RGBA")

            qr_size = 170
            qr_img = qr_img.resize((qr_size, qr_size), Image.Resampling.NEAREST)

            padding = 12
            qr_box_x = (width - qr_size - padding * 2) // 2
            qr_box_y = 480

            qr_wrap = Image.new("RGBA", (width, height), (0, 0, 0, 0))
            qr_wrap_draw = ImageDraw.Draw(qr_wrap)
            qr_wrap_draw.rounded_rectangle(
                [qr_box_x, qr_box_y, qr_box_x + qr_size + padding * 2, qr_box_y + qr_size + padding * 2],
                radius=14,
                fill="#ffffff"
            )
            img.paste(qr_wrap, (0, 0), qr_wrap)
            img.paste(qr_img, (qr_box_x + padding, qr_box_y + padding), qr_img)
        except Exception as e:
            logging.error(f"Error pasting QR code in Pillow card: {e}")

    # 2. رمز الباركود الخطي 1D Barcode (Code 128) لقارئ الباركود الليزري والمسدسات اليدوية
    if univ_id and str(univ_id) != "—":
        try:
            barcode_img = generate_barcode128_image(str(univ_id), height=40, module_width=2, quiet_zone=8)
            if barcode_img:
                b_w, b_h = barcode_img.size
                b_padding = 6
                b_box_x = (width - b_w - b_padding * 2) // 2
                b_box_y = 690

                b_wrap = Image.new("RGBA", (width, height), (0, 0, 0, 0))
                b_wrap_draw = ImageDraw.Draw(b_wrap)
                b_wrap_draw.rounded_rectangle(
                    [b_box_x, b_box_y, b_box_x + b_w + b_padding * 2, b_box_y + b_h + b_padding * 2],
                    radius=10,
                    fill="#ffffff"
                )
                img.paste(b_wrap, (0, 0), b_wrap)
                img.paste(barcode_img, (b_box_x + b_padding, b_box_y + b_padding))
        except Exception as e:
            logging.error(f"Error drawing 1D barcode on Pillow card: {e}")

    out_io = io.BytesIO()
    img.save(out_io, format="JPEG", quality=98, subsampling=0)
    return out_io.getvalue()

# -------------------------------------------------------------
# Handlers: القائمة الرئيسية واختيار القسم
# -------------------------------------------------------------
async def start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """عرض خياري: طلاب أو طالبات بعد أمر /start"""
    context.user_data.clear()
    keyboard = [
        [
            InlineKeyboardButton("👨‍🎓 سكن الطلاب (بنين)", callback_data="section_male"),
            InlineKeyboardButton("👩‍🎓 سكن الطالبات (بنات)", callback_data="section_female"),
        ]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)
    text = (
        "🏠 *مرحباً بك في نظام سكن الطلاب والطالبات الذكي*\n\n"
        "يرجى تحديد قسم السكن للمتابعة:"
    )
    if update.callback_query:
        await update.callback_query.answer()
        try:
            await update.callback_query.edit_message_text(text, reply_markup=reply_markup, parse_mode="Markdown")
        except Exception:
            await update.callback_query.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    elif update.message:
        await update.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    return ConversationHandler.END

async def select_section(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """اختيار القسم وحفظه وعرض قائمة الخدمات الخاصة به"""
    query = update.callback_query
    if query:
        await query.answer()
        if query.data == "section_female":
            context.user_data["section"] = "female"
        elif query.data == "section_male":
            context.user_data["section"] = "male"
    return await show_services_menu(update, context)

async def show_services_menu(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """عرض قائمة الخدمات وفقاً للقسم المختار (طلاب أو طالبات)"""
    section = context.user_data.get("section", "male")
    if section == "female":
        title = "👩‍🎓 *سكن الطالبات (بنات)*"
        welcome = "أهلاً بكِ في البوابة الذكية لسكن الطالبات."
    else:
        title = "👨‍🎓 *سكن الطلاب (بنين)*"
        welcome = "أهلاً بك في البوابة الذكية لسكن الطلاب."

    keyboard = [
        [InlineKeyboardButton("🪪 استخراج بطاقة السكن", callback_data="menu_card")],
        [InlineKeyboardButton("🔄 تجديد الفصل الدراسي", callback_data="menu_renewal")],
        [InlineKeyboardButton("🔧 الإبلاغ عن مشكلة صيانة", callback_data="menu_maintenance")],
        [InlineKeyboardButton("📶 مشكلة في الإنترنت WiFi", callback_data="menu_wifi")],
        [InlineKeyboardButton("🚨 حالات الطوارئ (24/7)", callback_data="menu_emergency")],
        [InlineKeyboardButton("📞 التواصل مع إدارة الإسكان", callback_data="menu_contact")],
        [InlineKeyboardButton("🔄 تغيير القسم (طلاب / طالبات)", callback_data="menu_start")],
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)
    text = f"{title}\n\n{welcome}\n\nاختر الخدمة التي تريدها:"

    query = update.callback_query
    if query:
        try:
            await query.edit_message_text(text, reply_markup=reply_markup, parse_mode="Markdown")
        except Exception:
            await query.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    elif update.message:
        await update.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    return ConversationHandler.END

# -------------------------------------------------------------
# Handlers: استخراج البطاقة الذكية (طلاب وطالبات)
# -------------------------------------------------------------
async def card_start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    if query:
        await query.answer("⏳ جاري فتح استخراج البطاقة...")

    section = context.user_data.get("section", "male")
    sec_name = "الطالبات" if section == "female" else "الطلاب"

    keyboard = [
        [InlineKeyboardButton("🔙 العودة لقائمة الخدمات", callback_data="menu_services")],
        [InlineKeyboardButton("🔄 تغيير القسم", callback_data="menu_start")]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)
    text = (
        f"🪪 *استخراج بطاقة سكن {sec_name}*\n\n"
        "يرجى كتابة *رقم الهوية الوطنية* (10 أرقام) أو *الرقم الجامعي*:"
    )
    if query and query.message:
        await query.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    elif update.message:
        await update.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    return CARD_WAITING_ID

async def card_got_id(update: Update, context: ContextTypes.DEFAULT_TYPE):
    university_id = update.message.text.strip()
    await update.message.reply_text("⏳ جاري التحقق من بياناتك في نظام الإسكان...")

    student, status = await verify_student(university_id)

    if status == "inactive":
        await update.message.reply_text(
            "❌ نعتذر، حسابك في نظام الإسكان غير نشط حالياً (طالب/ة غير مقيم/ة).\n"
            "يرجى مراجعة إدارة السكن لتفعيل حالتك أولاً.",
            parse_mode="Markdown"
        )
        return ConversationHandler.END
    elif not student:
        await update.message.reply_text(
            "❌ هويتك الوطنية أو رقمك الجامعي غير مسجل في نظام الإسكان. يرجى مراجعة إدارة السكن لتسجيل بياناتك أولاً.",
            parse_mode="Markdown"
        )
        return ConversationHandler.END

    selected_section = context.user_data.get("section", "")
    student_gender = str(student.get("gender") or "").lower()

    # التحقق الأمني من تطابق القسم
    if selected_section == "female" and student_gender == "male":
        await update.message.reply_text(
            "⚠️ نعتذر، هذا السجل مسجل في قسم *سكن الطلاب (بنين)*.\n"
            "يرجى كتابة /start واختيار قسم الطلاب للمتابعة.",
            parse_mode="Markdown"
        )
        return ConversationHandler.END

    if selected_section == "male" and student_gender == "female":
        await update.message.reply_text(
            "⚠️ هذا السجل مسجل في قسم *سكن الطالبات (بنات)*.\n"
            "يرجى كتابة /start واختيار قسم الطالبات للمتابعة.",
            parse_mode="Markdown"
        )
        return ConversationHandler.END

    context.user_data["student"] = student

    # قاعدة الخصوصية: الطالبات لا يُطلب منهن صورة شخصية إطلاقاً
    is_female = (selected_section == "female" or student_gender == "female")
    if is_female:
        await update.message.reply_text(
            f"✅ تم التحقق بنجاح — مرحباً بكِ *{student.get('full_name', '')}* 🌸\n\n"
            "⏳ جاري إصدار بطاقتك الجامعية الذكية فوراً وبشكل آمن...",
            parse_mode="Markdown"
        )
        await issue_and_send_card(update, student, context, has_photo=False)
        return ConversationHandler.END

    # الطلاب (بنين): يُطلب منهم رفع صورة شخصية رسمية
    await update.message.reply_text(
        f"✅ تم التحقق — مرحباً *{student.get('full_name', '')}*\n\n"
        "الآن أرسل *صورتك الشخصية الرسمية* (صورة واضحة بخلفية بيضاء):",
        parse_mode="Markdown"
    )
    return CARD_WAITING_PHOTO

async def card_photo_not_sent(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """توجيه الطالب في حال إرسال نص بدلاً من صورة"""
    await update.message.reply_text(
        "⚠️ يرجى إرسال صورتك الشخصية كصورة (Photo).\n\n"
        "أو اكتب /cancel لإلغاء العملية والعودة للقائمة."
    )
    return CARD_WAITING_PHOTO

async def card_got_photo(update: Update, context: ContextTypes.DEFAULT_TYPE):
    student = context.user_data.get("student", {})
    await update.message.reply_text("⏳ جاري حفظ صورتك وتوليد بطاقتك الذكية...")

    photo = None
    if update.message.photo:
        photo = update.message.photo[-1]
    elif update.message.document and update.message.document.mime_type and update.message.document.mime_type.startswith("image/"):
        photo = update.message.document
    else:
        await update.message.reply_text("⚠️ يرجى إرسال ملف صورة صالح (JPG أو PNG).")
        return CARD_WAITING_PHOTO

    tg_file     = await photo.get_file()
    photo_bytes = await tg_file.download_as_bytearray()

    # ضغط الصورة لتسريع الرفع وحفظ مساحة التخزين
    try:
        img = Image.open(io.BytesIO(photo_bytes))
        if img.mode in ("RGBA", "P"):
            img = img.convert("RGB")
        img.thumbnail((300, 300))
        out_io = io.BytesIO()
        img.save(out_io, format="JPEG", quality=75, optimize=True)
        photo_bytes = out_io.getvalue()
    except Exception as e:
        logging.warning(f"PIL compression error, using original photo: {e}")
        photo_bytes = bytes(photo_bytes)

    photo_b64 = f"data:image/jpeg;base64,{base64.b64encode(photo_bytes).decode()}"
    student_id = student.get("student_id")

    # حفظ الصورة في قاعدة بيانات السكن
    save_result = await api_put(f"/students/{student_id}", {"photo": photo_b64})
    if save_result and save_result.get("success"):
        logging.info(f"Photo saved for student {student_id}")

    await issue_and_send_card(update, student, context, has_photo=True)
    return ConversationHandler.END

async def issue_and_send_card(update: Update, student: dict, context: ContextTypes.DEFAULT_TYPE, has_photo=False):
    """دالة موحدة لتوليد بطاقة الطالب أو الطالبة وإرسالها"""
    student_id = student.get("student_id")

    # طلب استخراج الـ Badge والـ QR من الـ API
    badge_result = await api_post(f"/students/{student_id}/badge", {})

    qr_b64 = ""
    if badge_result and badge_result.get("success"):
        qr_b64 = badge_result.get("data", {}).get("qrPreview", "")
    else:
        err_msg = (badge_result or {}).get("message", "تعذر إصدار رمز البطاقة (QR)")
        logging.warning(f"Badge result warning for student {student_id}: {err_msg}")
        await update.message.reply_text(
            f"⚠️ *تنبيه:* {err_msg}.\nيرجى مراجعة إدارة السكن لاستكمال تفعيل بطاقتك.",
            parse_mode="Markdown"
        )
        return ConversationHandler.END

    name       = student.get("full_name", "—")
    major      = student.get("major", "—")
    level      = student.get("level", "—")
    univ_id    = student.get("university_id", "—")
    building   = student.get("building_name", "—")
    room       = student.get("room_number", "—")
    check_in   = student.get("check_in_date", "")
    gender     = student.get("gender", context.user_data.get("section", "male"))

    if check_in:
        try:
            check_in = datetime.fromisoformat(check_in.replace("Z", "")).strftime("%Y/%m/%d")
        except Exception:
            pass

    try:
        # توليد البطاقة عبر المعالج المتوازي لعدم حجز الـ Event Loop
        card_bytes = await asyncio.to_thread(
            generate_student_card_pillow,
            name=name,
            univ_id=univ_id,
            building=building,
            room=room,
            check_in_date=check_in,
            major=major,
            level=level,
            qr_b64=qr_b64,
            gender=gender
        )

        img_io = io.BytesIO(card_bytes)
        img_io.name = f"badge_{student_id}.jpg"
        prefix = "بطاقة سكنكِ الذكية جاهزة!" if gender == "female" else "بطاقة سكنك الذكية جاهزة!"
        caption = (
            f"✅ *{prefix}*\n\n"
            f"👤 {name}\n"
            f"🎓 {univ_id}\n"
            f"🏢 المبنى {building} / الغرفة {room}\n\n"
            "💡 يمكنك إبراز هذه البطاقة أو الرمز المشفر عند بوابات الدخول ومسؤولي الإشراف."
        )
        await update.message.reply_photo(photo=img_io, caption=caption, parse_mode="Markdown")

    except Exception as e:
        logging.error(f"Error generating card image: {e}", exc_info=e)
        if qr_b64:
            qr_data = qr_b64.split(",")[1] if "," in qr_b64 else qr_b64
            qr_io   = io.BytesIO(base64.b64decode(qr_data))
            qr_io.name = "qr.png"
            await update.message.reply_photo(
                photo=qr_io,
                caption=f"✅ *{name}*\n🎓 {univ_id}\n🏢 المبنى {building} / الغرفة {room}\n\n📱 رمز QR بطاقتك",
                parse_mode="Markdown"
            )

    await update.message.reply_text("اكتب /start للعودة للقائمة الرئيسية.")
    return ConversationHandler.END

# -------------------------------------------------------------
# Handlers: بلاغات الصيانة
# -------------------------------------------------------------
async def maint_start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    if query:
        await query.answer("⏳ جاري فتح نموذج الصيانة...")

    section = context.user_data.get("section", "male")
    sec_name = "الطالبات" if section == "female" else "الطلاب"

    keyboard = [
        [InlineKeyboardButton("🔙 العودة لقائمة الخدمات", callback_data="menu_services")],
        [InlineKeyboardButton("🔄 تغيير القسم", callback_data="menu_start")]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)
    text = (
        f"🔧 *الإبلاغ عن مشكلة صيانة ({sec_name})*\n\n"
        "يرجى كتابة *رقم الهوية الوطنية* (10 أرقام) أو *الرقم الجامعي*:"
    )
    if query and query.message:
        await query.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    elif update.message:
        await update.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    return MAINT_WAITING_ID

async def maint_got_id(update: Update, context: ContextTypes.DEFAULT_TYPE):
    university_id = update.message.text.strip()
    await update.message.reply_text("⏳ جاري التحقق...")

    student, _ = await verify_student(university_id)
    if not student:
        await update.message.reply_text(
            "❌ هويتك الوطنية أو رقمك الجامعي غير مسجل في نظام الإسكان. يرجى مراجعة إدارة السكن لتسجيل بياناتك أولاً.",
            parse_mode="Markdown"
        )
        return ConversationHandler.END

    context.user_data["student"] = student

    keyboard = [
        [InlineKeyboardButton("💡 كهرباء",  callback_data="loc_electrical")],
        [InlineKeyboardButton("🚿 سباكة",   callback_data="loc_plumbing")],
        [InlineKeyboardButton("❄️ تكييف",    callback_data="loc_ac")],
        [InlineKeyboardButton("🧹 نظافة",    callback_data="loc_cleaning")],
        [InlineKeyboardButton("🪑 أثاث",     callback_data="loc_furniture")],
        [InlineKeyboardButton("🔧 أخرى",     callback_data="loc_other")],
    ]
    await update.message.reply_text(
        f"✅ مرحباً *{student.get('full_name', '')}*\n\n"
        "اختر *مكان العطل*:",
        reply_markup=InlineKeyboardMarkup(keyboard),
        parse_mode="Markdown"
    )
    return MAINT_WAITING_LOC

async def maint_got_location(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()
    loc_key = query.data
    context.user_data["maint_location"]         = LOCATION_LABELS.get(loc_key, "Other")
    context.user_data["maint_location_display"] = LOCATION_DISPLAY.get(loc_key, "أخرى")

    await query.edit_message_text(
        f"📍 المكان: *{LOCATION_DISPLAY.get(loc_key)}*\n\n"
        "الآن اكتب *وصف المشكلة* بالتفصيل:",
        parse_mode="Markdown"
    )
    return MAINT_WAITING_DESC

async def maint_got_desc(update: Update, context: ContextTypes.DEFAULT_TYPE):
    description = update.message.text.strip()
    student  = context.user_data.get("student", {})
    location = context.user_data.get("maint_location", "")

    location_display = context.user_data.get("maint_location_display", location)
    full_desc = f"[{location_display}] {description}"

    await update.message.reply_text("⏳ جاري تسجيل البلاغ...")

    payload = {
        "student_id":  student.get("student_id"),
        "category":    location,
        "description": full_desc,
        "priority":    "Medium"
    }
    result = await api_post("/complaints", payload)

    if result and result.get("success"):
        complaint_id = result.get("data", {}).get("complaint_id", "—")
        await update.message.reply_text(
            f"✅ *تم تسجيل بلاغ الصيانة بنجاح!*\n\n"
            f"📋 رقم البلاغ: `{complaint_id}`\n"
            f"📍 المكان: {location_display}\n"
            f"📝 الوصف: {description}\n\n"
            "سيتم التواصل معك قريباً ومتابعة الطلب من فريق الصيانة.",
            parse_mode="Markdown"
        )

        try:
            sec_label = "سكن الطالبات" if context.user_data.get("section") == "female" else "سكن الطلاب"
            await update.get_bot().send_message(
                chat_id=ADMIN_CHAT_ID,
                text=(
                    f"🔧 *بلاغ صيانة جديد! ({sec_label})*\n"
                    f"👤 الطالب/ة: {student.get('full_name')}\n"
                    f"🏢 المبنى: {student.get('building_name', '—')}\n"
                    f"🚪 الغرفة: {student.get('room_number', '—')}\n"
                    f"📍 المكان: {location_display}\n"
                    f"📝 {description}"
                ),
                parse_mode="Markdown"
            )
        except Exception:
            pass
    else:
        await update.message.reply_text(
            "❌ حدث خطأ في تسجيل البلاغ. يرجى التواصل مع الإدارة مباشرة."
        )

    await update.message.reply_text("اكتب /start للعودة للقائمة الرئيسية.")
    return ConversationHandler.END

# -------------------------------------------------------------
# Handlers: بلاغات الإنترنت WiFi
# -------------------------------------------------------------
async def wifi_start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    if query:
        await query.answer("⏳ جاري فتح بلاغ الإنترنت...")

    section = context.user_data.get("section", "male")
    sec_name = "الطالبات" if section == "female" else "الطلاب"

    keyboard = [
        [InlineKeyboardButton("🔙 العودة لقائمة الخدمات", callback_data="menu_services")],
        [InlineKeyboardButton("🔄 تغيير القسم", callback_data="menu_start")]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)
    text = (
        f"📶 *الإبلاغ عن مشكلة في الإنترنت WiFi ({sec_name})*\n\n"
        "يرجى كتابة *رقم الهوية الوطنية* (10 أرقام) أو *الرقم الجامعي*:"
    )
    if query and query.message:
        await query.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    elif update.message:
        await update.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    return WIFI_WAITING_ID

async def wifi_got_id(update: Update, context: ContextTypes.DEFAULT_TYPE):
    university_id = update.message.text.strip()
    await update.message.reply_text("⏳ جاري التحقق...")

    student, _ = await verify_student(university_id)
    if not student:
        await update.message.reply_text(
            "❌ هويتك الوطنية أو رقمك الجامعي غير مسجل في نظام الإسكان. يرجى مراجعة إدارة السكن لتسجيل بياناتك أولاً.",
            parse_mode="Markdown"
        )
        return ConversationHandler.END

    context.user_data["student"] = student
    await update.message.reply_text(
        f"✅ مرحباً *{student.get('full_name', '')}*\n\n"
        "اكتب *وصف المشكلة* (مثال: لا يوجد اتصال في الغرفة، سرعة بطيئة، إلخ):",
        parse_mode="Markdown"
    )
    return WIFI_WAITING_DESC

async def wifi_got_desc(update: Update, context: ContextTypes.DEFAULT_TYPE):
    description = update.message.text.strip()
    student = context.user_data.get("student", {})

    await update.message.reply_text("⏳ جاري تسجيل البلاغ...")

    result = await api_post("/complaints", {
        "student_id":  student.get("student_id"),
        "category":    "Other",
        "description": f"[مشكلة إنترنت WiFi] {description}",
        "priority":    "Medium"
    })

    if result and result.get("success"):
        complaint_id = result.get("data", {}).get("complaint_id", "—")
        await update.message.reply_text(
            f"✅ *تم تسجيل بلاغ الإنترنت بنجاح!*\n\n"
            f"📋 رقم البلاغ: `{complaint_id}`\n"
            f"📝 المشكلة: {description}\n\n"
            "سيتم إرسال فني متخصص لمعاينة الشبكة في أقرب وقت.",
            parse_mode="Markdown"
        )
        try:
            sec_label = "سكن الطالبات" if context.user_data.get("section") == "female" else "سكن الطلاب"
            await update.get_bot().send_message(
                chat_id=ADMIN_CHAT_ID,
                text=(
                    f"📶 *بلاغ إنترنت جديد! ({sec_label})*\n"
                    f"👤 {student.get('full_name')}\n"
                    f"🏢 {student.get('building_name', '—')} | 🚪 {student.get('room_number', '—')}\n"
                    f"📝 {description}"
                ),
                parse_mode="Markdown"
            )
        except Exception:
            pass
    else:
        await update.message.reply_text("❌ حدث خطأ. تواصل مع الإدارة مباشرة.")

    await update.message.reply_text("اكتب /start للعودة للقائمة الرئيسية.")
    return ConversationHandler.END

# -------------------------------------------------------------
# Handlers: تجديد الفصل الدراسي للطلاب والطالبات
# -------------------------------------------------------------
async def renewal_start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    if query:
        await query.answer("⏳ جاري التحقق من حالة فترة التجديد...")

    section = context.user_data.get("section", "male")
    sec_name = "الطالبات" if section == "female" else "الطلاب"

    keyboard = [
        [InlineKeyboardButton("🔙 العودة لقائمة الخدمات", callback_data="menu_services")],
        [InlineKeyboardButton("🔄 تغيير القسم", callback_data="menu_start")]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)

    # التحقق الصارم من وجود فترة تجديد مفتوحة من قِبل مدير السكن
    status_res = await api_get("/renewals/status")
    is_open = bool(status_res and status_res.get("success") and status_res.get("data", {}).get("is_open"))
    period = (status_res or {}).get("data", {}).get("period") or {}

    if not is_open:
        closed_text = (
            "⛔ *فترة تجديد السكن مغلقة حالياً*\n\n"
            "عذراً، لا يمكن تجديد السكن أو رفع إيصالات السداد في الوقت الحالي.\n"
            "خدمة التجديد متاحة فقط خلال الفترة التي يفتحها *مدير السكن*، وبعد انتهائها يتم إغلاق التجديد تلقائياً."
        )
        if query and query.message:
            await query.message.reply_text(closed_text, reply_markup=reply_markup, parse_mode="Markdown")
        elif update.message:
            await update.message.reply_text(closed_text, reply_markup=reply_markup, parse_mode="Markdown")
        return ConversationHandler.END

    period_label = f"{period.get('semester', '')} ({period.get('academic_year', '')})".strip()
    end_date_line = ""
    if period.get("end_date"):
        try:
            end_dt = datetime.fromisoformat(str(period["end_date"]).replace("Z", "+00:00"))
            end_date_line = f"⏳ آخر موعد للتجديد: *{end_dt.strftime('%Y/%m/%d')}*\n"
        except Exception:
            pass

    text = (
        f"🔄 *خدمة تجديد السكن للفصل الجديد ({sec_name})*\n"
        f"📅 الفترة المفتوحة: *{period_label}*\n"
        f"{end_date_line}\n"
        "يرجى كتابة *رقم الهوية الوطنية* (10 أرقام) أو *الرقم الجامعي* للتحقق من أهليتك للتجديد:"
    )
    if query and query.message:
        await query.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    elif update.message:
        await update.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    return RENEWAL_WAITING_ID

async def renewal_got_id(update: Update, context: ContextTypes.DEFAULT_TYPE):
    university_id = update.message.text.strip()
    await update.message.reply_text("⏳ جاري التحقق من بياناتك في نظام الإسكان...")

    student, status = await verify_student(university_id)

    if not student:
        await update.message.reply_text(
            "❌ هويتك الوطنية أو رقمك الجامعي غير مسجل في نظام الإسكان. يرجى مراجعة إدارة السكن لتسجيل بياناتك أولاً.",
            parse_mode="Markdown"
        )
        return ConversationHandler.END

    selected_section = context.user_data.get("section", "")
    student_gender = str(student.get("gender") or "").lower()

    # التحقق الأمني من تطابق القسم
    if selected_section == "female" and student_gender == "male":
        await update.message.reply_text(
            "⚠️ هذا السجل مسجل في قسم *سكن الطلاب (بنين)*.\nيرجى كتابة /start واختيار قسم الطلاب للمتابعة.",
            parse_mode="Markdown"
        )
        return ConversationHandler.END

    if selected_section == "male" and student_gender == "female":
        await update.message.reply_text(
            "⚠️ هذا السجل مسجل في قسم *سكن الطالبات (بنات)*.\nيرجى كتابة /start واختيار قسم الطالبات للمتابعة.",
            parse_mode="Markdown"
        )
        return ConversationHandler.END

    context.user_data["renewal_student"] = student

    keyboard = [
        [InlineKeyboardButton("🛏️ غرفة ثنائية (1,200 ريال)", callback_data="renew_room_double")],
        [InlineKeyboardButton("🛏️🛏️ غرفة ثلاثية (1,000 ريال)", callback_data="renew_room_triple")],
        [InlineKeyboardButton("🔙 إلغاء والعودة للقائمة", callback_data="menu_services")]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)

    current_room = student.get("room_number", "—")
    building_name = student.get("building_name", "—")

    await update.message.reply_text(
        f"✅ مرحباً بك *{student.get('full_name', '')}*\n"
        f"• الرقم الجامعي: `{student.get('university_id', '—')}`\n"
        f"• الغرفة الحالية: {current_room} (مبنى {building_name})\n\n"
        "يرجى اختيار *نوع الغرفة المطلوب* للفصل الدراسي الجديد:",
        reply_markup=reply_markup,
        parse_mode="Markdown"
    )
    return RENEWAL_WAITING_ROOM

async def renewal_got_room(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    await query.answer()

    choice = query.data
    student = context.user_data.get("renewal_student", {})

    if choice == "renew_room_triple":
        room_type = "triple"
        room_name = "غرفة ثلاثية"
        amount = 1000
    else:
        room_type = "double"
        room_name = "غرفة ثنائية"
        amount = 1200

    context.user_data["renewal_room_type"] = room_type
    context.user_data["renewal_room_name"] = room_name
    context.user_data["renewal_amount"] = amount

    keyboard = [
        [InlineKeyboardButton("🔙 إلغاء والعودة للقائمة", callback_data="menu_services")]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)

    text = (
        f"📋 *بيانات طلب التجديد:*\n\n"
        f"👤 الطالب: *{student.get('full_name', '')}*\n"
        f"🛏️ نوع الغرفة المختار: *{room_name}*\n"
        f"💰 المبلغ المطلوب سداده: *{amount:,} ريال سعودي*\n\n"
        "📎 *الخطوة التالية:*\n"
        "يرجى الآن رفع *صورة إيصال السداد البنكي* أو *ملف الإيصال (صورة أو ملف PDF)* لإتمام عملية التجديد:"
    )
    try:
        await query.edit_message_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    except Exception:
        await query.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")

    return RENEWAL_WAITING_RECEIPT

async def renewal_receipt_not_sent(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text(
        "⚠️ يرجى إرسال ملف الإيصال كصورة أو مستند PDF.\n\n"
        "أو اكتب /cancel لإلغاء العملية والعودة للقائمة."
    )
    return RENEWAL_WAITING_RECEIPT

async def renewal_got_receipt(update: Update, context: ContextTypes.DEFAULT_TYPE):
    student = context.user_data.get("renewal_student", {})
    room_type = context.user_data.get("renewal_room_type", "double")
    room_name = context.user_data.get("renewal_room_name", "غرفة ثنائية")
    amount = context.user_data.get("renewal_amount", 1200)

    await update.message.reply_text("⏳ جاري استلام وحفظ ملف الإيصال وربطه بملفك السكني...")

    file_bytes = None
    file_mime = "image/jpeg"
    file_name = f"receipt_{student.get('student_id')}.jpg"

    if update.message.photo:
        photo = update.message.photo[-1]
        tg_file = await photo.get_file()
        file_bytes = await tg_file.download_as_bytearray()
        file_mime = "image/jpeg"
        file_name = f"receipt_{student.get('student_id')}_{int(datetime.now().timestamp())}.jpg"
    elif update.message.document:
        doc = update.message.document
        tg_file = await doc.get_file()
        file_bytes = await tg_file.download_as_bytearray()
        file_mime = doc.mime_type or "application/pdf"
        file_name = doc.file_name or f"receipt_{student.get('student_id')}.pdf"
    else:
        await update.message.reply_text("⚠️ نوع الملف غير مدعوم. يرجى إرسال صورة واضحة أو ملف PDF.")
        return RENEWAL_WAITING_RECEIPT

    b64_data = f"data:{file_mime};base64,{base64.b64encode(file_bytes).decode()}"

    payload = {
        "student_id": student.get("student_id"),
        "university_id": student.get("university_id"),
        "national_id": student.get("national_id"),
        "room_type": room_type,
        "receipt_data": b64_data,
        "file_name": file_name
    }

    result = await api_post("/renewals/submit-receipt", payload)

    if result and result.get("success"):
        await update.message.reply_text(
            f"✅ *تم استلام طلب تجديد السكن وإيصال السداد بنجاح!*\n\n"
            f"📋 *ملخص الطلب:*\n"
            f"• اسم الطالب: *{student.get('full_name')}*\n"
            f"• الرقم الجامعي: `{student.get('university_id', '—')}`\n"
            f"• نوع الغرفة المطلوب: *{room_name}*\n"
            f"• المبلغ المسدد: *{amount:,} ريال سعودي*\n"
            f"• حالة الطلب: *تم الرفع ومتاح للمشرفين*\n\n"
            "📁 تم حفظ الإيصال مباشرة في ملفك الرسمي ضمن وثائق السكن، وسيتم تدقيقه واعتماد التجديد من قِبل إدارة الإسكان.",
            parse_mode="Markdown"
        )
        try:
            sec_label = "سكن الطالبات" if context.user_data.get("section") == "female" else "سكن الطلاب"
            await update.get_bot().send_message(
                chat_id=ADMIN_CHAT_ID,
                text=(
                    f"💳 *إيصال تجديد جديد! ({sec_label})*\n"
                    f"👤 {student.get('full_name')} ({student.get('university_id', '—')})\n"
                    f"🛏️ {room_name} | 💰 {amount} ر.س\n"
                    f"📄 تم إرفاق الإيصال بملف الطالب في لوحة التحكم."
                ),
                parse_mode="Markdown"
            )
        except Exception:
            pass
    else:
        err_msg = (result or {}).get("message", "حدث خطأ أثناء حفظ الإيصال")
        await update.message.reply_text(
            f"⚠️ *تنبيه:* {err_msg}\nيرجى المحاولة لاحقاً أو مراجعة إدارة السكن مباشرة.",
            parse_mode="Markdown"
        )

    await update.message.reply_text("اكتب /start للعودة للقائمة الرئيسية.")
    return ConversationHandler.END

# -------------------------------------------------------------
# Handlers: طوارئ السكن، التواصل، والإلغاء
# -------------------------------------------------------------
async def emergency_info(update: Update, context: ContextTypes.DEFAULT_TYPE):
    """عرض حالات ورقم وتنبيه طوارئ السكن المعتمد كنص مباشر بدون صورة"""
    query = update.callback_query
    if query:
        await query.answer()

    keyboard = [
        [InlineKeyboardButton("🔙 العودة لقائمة الخدمات", callback_data="menu_services")],
        [InlineKeyboardButton("🔄 تغيير القسم", callback_data="menu_start")]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)

    emergency_phone = "0503989512"

    text = (
        "🚨 *في حالات الطوارئ: سرعة الاستجابة تبدأ باتصالك*\n"
        "🏛️ *جامعة نجران — عمادة شؤون الطلاب*\n\n"
        "حرصاً على سرعة الاستجابة للحالات العاجلة، يرجى استخدام رقم الطوارئ للحالات التالية فقط:\n\n"
        "⚡ *انقطاع الكهرباء:*\n"
        "انقطاع التيار الكهربائي عن الوحدة السكنية بشكلٍ كامل.\n\n"
        "💧 *انقطاع المياه:*\n"
        "انقطاع إمدادات المياه عن الوحدة السكنية بشكلٍ كامل.\n\n"
        "🚪 *تعذر الخروج من الوحدة السكنية:*\n"
        "بسبب عطل طارئ.\n\n"
        "🛗 *الاحتجاز:*\n"
        "داخل المصعد.\n\n"
        "━━━━━━━━━━━━━━━━━━━━\n"
        f"📞 *رقم الطوارئ:* `{emergency_phone}`\n"
        "🕒 *متاح على مدار الساعة، طوال أيام الأسبوع (24/7)*\n"
        "━━━━━━━━━━━━━━━━━━━━\n\n"
        "⚠️ *تنبيه:*\n"
        "يُخصص رقم الطوارئ للحالات الطارئة فقط ولا تُستقبل من خلاله طلبات الصيانة الاعتيادية."
    )

    if query and query.message:
        try:
            await query.edit_message_text(text, reply_markup=reply_markup, parse_mode="Markdown")
        except Exception:
            await query.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    elif update.message:
        await update.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")

    return ConversationHandler.END

async def contact_admin(update: Update, context: ContextTypes.DEFAULT_TYPE):
    query = update.callback_query
    if query:
        await query.answer()

    section = context.user_data.get("section", "male")
    keyboard = [
        [InlineKeyboardButton("🚨 رقم طوارئ السكن (24/7)", callback_data="menu_emergency")],
        [InlineKeyboardButton("🔙 العودة لقائمة الخدمات", callback_data="menu_services")],
        [InlineKeyboardButton("🔄 تغيير القسم", callback_data="menu_start")]
    ]
    reply_markup = InlineKeyboardMarkup(keyboard)

    if section == "female":
        office_info = "🏢 مكتب مشرفة إسكان الطالبات: مبنى سكن الطالبات — مكتب الإشراف النسائي"
    else:
        office_info = "🏢 مكتب إدارة إسكان الطلاب: المبنى 65 — الدور الأرضي — شقة 4"

    emergency_phone = "0503989512"

    text = (
        "📞 *التواصل مع إدارة الإسكان وعمادة شؤون الطلاب*\n\n"
        f"🚨 *رقم الطوارئ المعتمد (24/7):* `{emergency_phone}`\n"
        "_(مخصص لحالات انقطاع الكهرباء أو المياه الكامل، الاحتجاز بالمصعد، تعذر الخروج)_\n\n"
        "🏢 إدارة عمادة شؤون الطلاب: المبنى رقم 3 — الدور الأول\n"
        f"{office_info}\n"
        "🕐 ساعات العمل الرسمية: الأحد–الخميس 8ص–2م\n\n"
        "اكتب /start للعودة للقائمة الرئيسية."
    )
    if query and query.message:
        try:
            await query.edit_message_text(text, reply_markup=reply_markup, parse_mode="Markdown")
        except Exception:
            await query.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    elif update.message:
        await update.message.reply_text(text, reply_markup=reply_markup, parse_mode="Markdown")
    return ConversationHandler.END

async def cancel(update: Update, context: ContextTypes.DEFAULT_TYPE):
    context.user_data.clear()
    await update.message.reply_text("❌ تم الإلغاء. اكتب /start للبدء من جديد.")
    return ConversationHandler.END

async def error_handler(update: object, context: ContextTypes.DEFAULT_TYPE) -> None:
    """معالجة الأخطاء بشكل لطيف دون إيقاف البوت"""
    from telegram.error import Forbidden, NetworkError
    if isinstance(context.error, Forbidden):
        logging.warning(f"تنبيه: قام المستخدم بحظر البوت: {context.error}")
    elif isinstance(context.error, NetworkError):
        logging.warning(f"تنبيه: حدث خطأ في اتصال الشبكة مع خوادم تيليجرام: {context.error}")
    else:
        logging.error(f"حدث خطأ غير متوقع: {context.error}", exc_info=context.error)

    try:
        if isinstance(update, Update):
            if update.message:
                await update.message.reply_text("⚠️ حدث خطأ غير متوقع أثناء معالجة الطلب. يرجى كتابة /start للمحاولة من جديد.")
            elif update.callback_query and update.callback_query.message:
                await update.callback_query.message.reply_text("⚠️ حدث خطأ غير متوقع. يرجى كتابة /start للمحاولة من جديد.")
    except Exception:
        pass

# -------------------------------------------------------------
# Keep-Alive وخادم Railway Health Check
# -------------------------------------------------------------
async def keep_alive_task(application):
    """مهمة خلفية غير متزامنة لإبقاء الـ API نشطاً كل 4 دقائق"""
    client = get_http_client()
    health_url = API_BASE_URL.replace("/api", "").rstrip("/") + "/health"
    while True:
        try:
            await asyncio.sleep(240)
            r = await client.get(health_url)
            if r.status_code == 200:
                logging.info("Keep-Alive ping: Backend API is awake (200 OK)")
            else:
                logging.warning(f"Keep-Alive ping response status: {r.status_code}")
        except Exception as e:
            logging.warning(f"Keep-Alive ping error: {e}")

async def post_init(application):
    """تهيئة مبدئية غير متزامنة عند إقلاع البوت"""
    # تجديد التوكن وتجهيز الاتصال فوراً
    await refresh_token()
    asyncio.create_task(keep_alive_task(application))
    logging.info("تم تفعيل مهمة الـ Keep-Alive للباك إند والتهيئة الأولية بنجاح")

class RailwayHealthHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(b'{"status":"OK","service":"Telegram Bot Worker"}')

    def log_message(self, format, *args):
        return

def start_health_server():
    try:
        port = int(os.getenv("PORT", "8080"))
        server = HTTPServer(("0.0.0.0", port), RailwayHealthHandler)
        logging.info(f"Railway Health Check Server listening on port {port}")
        server.serve_forever()
    except Exception as e:
        logging.error(f"Error in health server: {e}")

# -------------------------------------------------------------
# دالة التشغيل الرئيسية
# -------------------------------------------------------------
def main():
    logging.basicConfig(
        format="%(asctime)s — %(levelname)s — %(message)s",
        level=logging.INFO
    )

    # تجهيز قوالب البطاقة والشعار والخطوط في الذاكرة
    init_card_templates()

    # تشغيل خادم فحص الصحة لمنصة Railway في خيط منفصل
    threading.Thread(target=start_health_server, daemon=True).start()

    app = (
        ApplicationBuilder()
        .token(BOT_TOKEN)
        .post_init(post_init)
        .post_shutdown(close_http_client)
        .build()
    )

    card_conv = ConversationHandler(
        entry_points=[CallbackQueryHandler(card_start, pattern="^menu_card$")],
        states={
            CARD_WAITING_ID: [MessageHandler(filters.TEXT & ~filters.COMMAND, card_got_id)],
            CARD_WAITING_PHOTO: [
                MessageHandler(filters.PHOTO | filters.Document.IMAGE, card_got_photo),
                MessageHandler(filters.TEXT & ~filters.COMMAND, card_photo_not_sent)
            ],
        },
        fallbacks=[
            CommandHandler("cancel", cancel),
            CommandHandler("start", start),
            CommandHandler("emergency", emergency_info),
            CallbackQueryHandler(start, pattern="^menu_start$"),
            CallbackQueryHandler(show_services_menu, pattern="^menu_services$"),
            CallbackQueryHandler(select_section, pattern="^section_(male|female)$"),
            CallbackQueryHandler(contact_admin, pattern="^menu_contact$"),
            CallbackQueryHandler(emergency_info, pattern="^menu_emergency$"),
            CallbackQueryHandler(card_start, pattern="^menu_card$"),
            CallbackQueryHandler(renewal_start, pattern="^menu_renewal$"),
            CallbackQueryHandler(maint_start, pattern="^menu_maintenance$"),
            CallbackQueryHandler(wifi_start, pattern="^menu_wifi$"),
        ],
        allow_reentry=True,
    )

    maint_conv = ConversationHandler(
        entry_points=[CallbackQueryHandler(maint_start, pattern="^menu_maintenance$")],
        states={
            MAINT_WAITING_ID:     [MessageHandler(filters.TEXT & ~filters.COMMAND, maint_got_id)],
            MAINT_WAITING_LOC:    [CallbackQueryHandler(maint_got_location, pattern="^loc_")],
            MAINT_WAITING_DESC:   [MessageHandler(filters.TEXT & ~filters.COMMAND, maint_got_desc)],
        },
        fallbacks=[
            CommandHandler("cancel", cancel),
            CommandHandler("start", start),
            CommandHandler("emergency", emergency_info),
            CallbackQueryHandler(start, pattern="^menu_start$"),
            CallbackQueryHandler(show_services_menu, pattern="^menu_services$"),
            CallbackQueryHandler(select_section, pattern="^section_(male|female)$"),
            CallbackQueryHandler(contact_admin, pattern="^menu_contact$"),
            CallbackQueryHandler(emergency_info, pattern="^menu_emergency$"),
            CallbackQueryHandler(card_start, pattern="^menu_card$"),
            CallbackQueryHandler(renewal_start, pattern="^menu_renewal$"),
            CallbackQueryHandler(wifi_start, pattern="^menu_wifi$"),
        ],
        allow_reentry=True,
    )

    wifi_conv = ConversationHandler(
        entry_points=[CallbackQueryHandler(wifi_start, pattern="^menu_wifi$")],
        states={
            WIFI_WAITING_ID:      [MessageHandler(filters.TEXT & ~filters.COMMAND, wifi_got_id)],
            WIFI_WAITING_DESC:    [MessageHandler(filters.TEXT & ~filters.COMMAND, wifi_got_desc)],
        },
        fallbacks=[
            CommandHandler("cancel", cancel),
            CommandHandler("start", start),
            CommandHandler("emergency", emergency_info),
            CallbackQueryHandler(start, pattern="^menu_start$"),
            CallbackQueryHandler(show_services_menu, pattern="^menu_services$"),
            CallbackQueryHandler(select_section, pattern="^section_(male|female)$"),
            CallbackQueryHandler(contact_admin, pattern="^menu_contact$"),
            CallbackQueryHandler(emergency_info, pattern="^menu_emergency$"),
            CallbackQueryHandler(card_start, pattern="^menu_card$"),
            CallbackQueryHandler(renewal_start, pattern="^menu_renewal$"),
            CallbackQueryHandler(maint_start, pattern="^menu_maintenance$"),
        ],
        allow_reentry=True,
    )

    renewal_conv = ConversationHandler(
        entry_points=[CallbackQueryHandler(renewal_start, pattern="^menu_renewal$")],
        states={
            RENEWAL_WAITING_ID: [MessageHandler(filters.TEXT & ~filters.COMMAND, renewal_got_id)],
            RENEWAL_WAITING_ROOM: [
                CallbackQueryHandler(renewal_got_room, pattern="^renew_room_(double|triple)$"),
                CallbackQueryHandler(show_services_menu, pattern="^menu_services$")
            ],
            RENEWAL_WAITING_RECEIPT: [
                MessageHandler(filters.PHOTO | filters.Document.ALL, renewal_got_receipt),
                MessageHandler(filters.TEXT & ~filters.COMMAND, renewal_receipt_not_sent)
            ],
        },
        fallbacks=[
            CommandHandler("cancel", cancel),
            CommandHandler("start", start),
            CommandHandler("emergency", emergency_info),
            CallbackQueryHandler(start, pattern="^menu_start$"),
            CallbackQueryHandler(show_services_menu, pattern="^menu_services$"),
            CallbackQueryHandler(select_section, pattern="^section_(male|female)$"),
            CallbackQueryHandler(contact_admin, pattern="^menu_contact$"),
            CallbackQueryHandler(emergency_info, pattern="^menu_emergency$"),
            CallbackQueryHandler(card_start, pattern="^menu_card$"),
            CallbackQueryHandler(maint_start, pattern="^menu_maintenance$"),
            CallbackQueryHandler(wifi_start, pattern="^menu_wifi$"),
        ],
        allow_reentry=True,
    )

    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler("emergency", emergency_info))
    app.add_handler(card_conv)
    app.add_handler(renewal_conv)
    app.add_handler(maint_conv)
    app.add_handler(wifi_conv)
    app.add_handler(CallbackQueryHandler(select_section, pattern="^section_(male|female)$"))
    app.add_handler(CallbackQueryHandler(show_services_menu, pattern="^menu_services$"))
    app.add_handler(CallbackQueryHandler(start, pattern="^menu_start$"))
    app.add_handler(CallbackQueryHandler(contact_admin, pattern="^menu_contact$"))
    app.add_handler(CallbackQueryHandler(emergency_info, pattern="^menu_emergency$"))
    app.add_handler(CallbackQueryHandler(card_start, pattern="^menu_card$"))
    app.add_handler(CallbackQueryHandler(renewal_start, pattern="^menu_renewal$"))
    app.add_handler(CallbackQueryHandler(maint_start, pattern="^menu_maintenance$"))
    app.add_handler(CallbackQueryHandler(wifi_start, pattern="^menu_wifi$"))
    app.add_error_handler(error_handler)

    logging.info("Bot is running...")
    app.run_polling()

if __name__ == "__main__":
    main()
