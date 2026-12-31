FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ffmpeg ca-certificates \
    && python3 -m venv /opt/velo-venv \
    && /opt/velo-venv/bin/pip install --no-cache-dir --upgrade 'yt-dlp[default,curl-cffi]' \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY index.html style.css app.js tools.js catalog.mjs text-tools.mjs server.mjs metadata.mjs photos.mjs sources.mjs convert.mjs limits.mjs favicon.svg extension.zip ./
COPY icons ./icons
COPY dailymotion.py ./
ENV VELO_PYTHON=/opt/velo-venv/bin/python VELO_FFMPEG=/usr/bin/ffmpeg
USER node
CMD ["node", "server.mjs"]
