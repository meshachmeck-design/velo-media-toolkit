FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ffmpeg ca-certificates \
    && python3 -m venv /opt/velo-venv \
    && /opt/velo-venv/bin/pip install --no-cache-dir --upgrade 'yt-dlp[default]' \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY source.zip /tmp/velo-source.zip
RUN python3 -m zipfile -e /tmp/velo-source.zip /app && rm /tmp/velo-source.zip
ENV VELO_PYTHON=/opt/velo-venv/bin/python VELO_FFMPEG=/usr/bin/ffmpeg
USER node
CMD ["node", "server.mjs"]
