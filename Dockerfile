# --- build the React UI
FROM node:22-alpine AS web
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# --- Python API serving the UI
FROM python:3.12-slim
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY Sunrise_PMS_Model.xlsx /app/Sunrise_PMS_Model.xlsx
COPY --from=web /app/frontend/dist /app/frontend/dist
RUN mkdir -p data
ENV DATABASE_URL=sqlite:////app/backend/data/appraisal.db DATA_DIR=/app/backend/data DEMO_MODE=1
EXPOSE 8765
CMD ["sh", "-c", "[ -f data/appraisal.db ] || python seed.py; uvicorn app.main:app --host 0.0.0.0 --port 8765"]
