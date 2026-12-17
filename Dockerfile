# ==========================================
# Dockerfile - Telegram Bot Worker for Railway
# ==========================================
FROM python:3.11-slim

WORKDIR /app

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy bot files + assets
COPY dormitory_bot.py .
COPY logo.png .
COPY arabic_font.ttf .

# Unbuffered output for real-time logs
ENV PYTHONUNBUFFERED=1

CMD ["python", "dormitory_bot.py"]
