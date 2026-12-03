# 1단계: React 프론트엔드 빌드
# 6주차에서 배운 FROM으로 프론트엔드 빌드용 Node 베이스 이미지를 지정함
FROM node:20-slim AS frontend-builder
# 6주차에서 배운 WORKDIR로 작업 디렉토리를 설정함
WORKDIR /frontend
# 6주차에서 배운 레이어 캐시 활용을 위해 전체 소스보다 package.json을 먼저 복사해서 빌드 시간을 줄임
COPY frontend/package*.json ./
# 6주차에서 배운 RUN으로 이미지 빌드 시 프론트엔드 패키지를 설치함
RUN npm ci
COPY frontend/ ./
RUN npm run build

# 2단계: Python 백엔드 + 빌드된 프론트엔드 서빙
# 6주차에서 배운 FROM으로 백엔드 실행용 경량 파이썬 이미지를 지정함
FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=5000 \
    DB_PATH=/app/data/salmanhi.db

WORKDIR /app

# 6주차에서 배운 레이어 캐시 최적화를 위해 코드 수정 시 pip install을 다시 실행하지 않도록 requirements.txt를 먼저 복사함
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && groupadd --system app \
    && useradd --system --gid app --create-home app \
    && mkdir -p /app/data \
    && chown -R app:app /app

# 6주차에서 배운 .dockerignore에 .env, .git, node_modules 등을 넣어 불필요하거나 민감한 파일이 이미지에 들어가지 않게 제외함
COPY --chown=app:app . .
# 1단계 빌드 결과물(dist)만 가져와서 최종 이미지 용량을 줄임
COPY --from=frontend-builder --chown=app:app /frontend/dist ./frontend/dist

# 보안을 위해 root 대신 일반 사용자(app) 권한으로 실행함
USER app

EXPOSE 5000

# 6주차에서 배운 CMD로 컨테이너 시작 시 Gunicorn 웹 서버가 실행되게 설정함
CMD ["gunicorn", "--bind=0.0.0.0:5000", "--workers=2", "--threads=4", "--timeout=120", "--access-logfile=-", "--error-logfile=-", "app:app"]
