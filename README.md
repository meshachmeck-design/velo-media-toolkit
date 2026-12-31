# Velo

Velo is a media toolkit with video and public social photo downloads, image conversion, audio and video conversion, and text tools.

The application source is available under the [MIT license](LICENSE). Third-party dependencies and brand icons retain their own licenses and trademark rights. See [icon notices](icons/README.md).

## Tools

Open **All tools** to search the catalog. It includes dedicated PNG, JPG and WebP conversion pages, audio and video format pairs, GIF conversion, JSON and CSV conversion, XML and JSON conversion, JSON formatting, Base64 and URL encoding.

Image and text tools run in the browser. Media conversion uses the server and accepts files up to 32 MB. Output is limited to 10 minutes and 100 MB. Video conversions require a video stream. Animated images are converted using the first frame.

The main downloader accepts a single public link and offers Video, Images, and Video + Images modes. Video results default to the highest available resolution. Image extraction supports publicly exposed post images from sources including Instagram, TikTok, Facebook, Pinterest, Reddit, X and Bluesky. Some sources provide only video or expose only a preview. Platforms can block requests or require sign-in. Private posts and account cookies are unsupported. Video downloads use yt-dlp and FFmpeg. Use these tools only for content you own or have permission to save.

## Run on Windows

Install Node.js 20 or newer and Python 3.10 or newer, then run

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

Open http://127.0.0.1:8765. You can also use launch.cmd. The local server listens on loopback only.

## Deploy to Render

The repository includes a Dockerfile and render.yaml for a free Render web service. Render assigns an HTTPS address under onrender.com. The name must be available.

1. Put the project source in a GitHub repository. Include Dockerfile, render.yaml, .dockerignore, the app files, icons and extension.zip. Do not upload .venv or private files.
2. In the [Render dashboard](https://dashboard.render.com/), choose New, Blueprint and connect the repository.
3. Review the free plan and apply the blueprint.
4. Open the assigned HTTPS address. The included blueprint enables anonymous access.

For a manually created Docker web service, set VELO_ALLOW_ANONYMOUS=1 to enable anonymous access. To require a password instead, remove that setting and set VELO_ACCESS_PASSWORD to a unique password of at least 12 characters. Sign in as `velo`. Render supplies PORT and RENDER_EXTERNAL_HOSTNAME. For another HTTPS host, set VELO_PUBLIC=1 and VELO_PUBLIC_HOST to its exact hostname as well.

Render's free service can sleep after 15 minutes of inactivity and take about a minute to wake. Free instance hours and outbound bandwidth are limited. Temporary files disappear on restart. Extraction depends on platform access from the hosting provider, and free compute can be slow for conversions. Check [Render's free service limits](https://render.com/docs/free) before deploying. Keep the service password private and rotate it if exposed.

## Privacy and operations

Social link requests are sent to the source platform. Photo bytes are fetched from platform CDNs through the server. Video downloads and media conversions use temporary server storage that is removed after the request. In hosted mode, uploaded media is sent to the hosting provider. No account cookies are collected. Recent video metadata is cached in memory for up to 15 minutes.

Only use public mode behind HTTPS. Anonymous mode limits API requests per client and globally, and allows two concurrent jobs. Public video downloads require a known duration of at most 10 minutes and are limited to 100 MB. Limits are held in memory and reset on restart. This service is intended for light traffic on free hosting.

## Tests

After local setup, run

```powershell
node --test *.test.mjs
```

The integration test starts a local server, checks all tool routes and converts a generated WAV fixture to MP3 using FFmpeg.

## Browser extension

The extension ZIP opens links in the local Velo address. Extract it and load the unpacked extension in Chrome or Edge Developer mode. For a hosted installation, update the URL in extension/background.js to your HTTPS Velo address before loading it.
