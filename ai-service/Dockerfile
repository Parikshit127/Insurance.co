# Build context is ai-service/:  docker build ai-service
FROM python:3.12-slim

WORKDIR /srv

# The project is not an installable package yet (no README, no package dir
# matching its name), so install its declared dependencies directly.
COPY pyproject.toml .
RUN python -c "import tomllib; print('\n'.join(tomllib.load(open('pyproject.toml', 'rb'))['project']['dependencies']))" > requirements.txt \
  && pip install --no-cache-dir -r requirements.txt

COPY app app

EXPOSE 8000
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
