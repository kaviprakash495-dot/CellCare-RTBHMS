
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1
ENV APP_ENV=production
ENV DEBUG=False
ENV SQL_ECHO=false

WORKDIR /app

# Create non-root application user
RUN useradd -m -u 10001 cellcare

# Install Python dependencies
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend source and trained ML models
COPY src ./src
COPY models ./models

# Set application ownership
RUN chown -R cellcare:cellcare /app

USER cellcare

EXPOSE 8000

# Container health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD python -c "import socket; socket.create_connection(('127.0.0.1', 8000), timeout=5).close()" || exit 1

# Start FastAPI
CMD ["uvicorn", "src.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "2"]
