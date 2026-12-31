"""Read public Dailymotion player metadata and HLS format information."""
import json
import re
import sys
from urllib.parse import urljoin, urlparse

from curl_cffi import requests


def allowed_url(url):
    parsed = urlparse(url)
    host = parsed.hostname or ""
    return (parsed.scheme == "https" and not parsed.username and not parsed.password
            and parsed.port is None and any(host == d or host.endswith("." + d)
                                          for d in ("dailymotion.com", "dmcdn.net")))


def read_public(url):
    for _ in range(4):
        if not allowed_url(url):
            raise ValueError("The stream host is unavailable.")
        response = requests.get(url, impersonate="firefox", timeout=15, allow_redirects=False)
        if response.status_code in (301, 302, 303, 307, 308):
            url = urljoin(url, response.headers.get("location", ""))
            continue
        if response.status_code != 200:
            raise ValueError("Dailymotion did not allow the hosting server to access the stream.")
        return response.text, url
    raise ValueError("The stream redirected too many times.")


def parse_master(text, base):
    formats = []
    lines = [line.strip() for line in text.splitlines()]
    for i, line in enumerate(lines):
        if not line.startswith("#EXT-X-STREAM-INF:") or i + 1 >= len(lines):
            continue
        resolution = re.search(r"RESOLUTION=(\d+)x(\d+)", line)
        if not resolution:
            continue
        url = urljoin(base, lines[i + 1])
        if not allowed_url(url) or lines[i + 1].startswith("#"):
            continue
        codecs = re.search(r'CODECS="([^"]+)"', line)
        values = codecs.group(1).split(",") if codecs else []
        video = next((c for c in values if c.startswith(("avc", "hvc", "hev", "vp", "av01"))), "avc1")
        audio = next((c for c in values if c.startswith(("mp4a", "opus", "ac-3", "ec-3"))), "none")
        width, height = map(int, resolution.groups())
        formats.append({"format_id": "hls-" + str(height), "url": url, "protocol": "m3u8_native",
                        "ext": "mp4", "width": width, "height": height, "vcodec": video, "acodec": audio})
    return formats


def main(video_id):
    if not re.fullmatch(r"[A-Za-z0-9]{5,30}", video_id):
        raise ValueError("Invalid Dailymotion video ID.")
    raw, _ = read_public("https://www.dailymotion.com/player/metadata/video/" + video_id + "?app=com.dailymotion.neon")
    meta = json.loads(raw)
    if meta.get("error") or meta.get("private") or meta.get("is_password_protected") or meta.get("protected_delivery"):
        raise ValueError("This video is private, protected or unavailable.")
    if meta.get("stream_type") != "recorded":
        raise ValueError("Live streams are unavailable.")
    for item in (meta.get("qualities") or {}).get("auto", []):
        if item.get("type") == "application/x-mpegURL" and item.get("url"):
            master, base = read_public(item["url"])
            formats = parse_master(master, base)
            if formats:
                return {"id": video_id, "title": meta.get("title") or video_id, "duration": meta.get("duration"),
                        "webpage_url": "https://www.dailymotion.com/video/" + video_id,
                        "extractor": "dailymotion", "extractor_key": "Dailymotion", "formats": formats}
    raise ValueError("Dailymotion did not provide playable video formats to the hosting server.")


if __name__ == "__main__":
    try:
        print(json.dumps(main(sys.argv[1])))
    except Exception as error:
        # Network exceptions can include signed stream URLs. Keep them private.
        message = str(error) if isinstance(error, ValueError) and not isinstance(error, json.JSONDecodeError) else "Dailymotion is unavailable."
        print(json.dumps({"error": message}))
