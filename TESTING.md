# Verification

The local API was tested with these public links during development.

| Platform | Link | Result |
| --- | --- | --- |
| YouTube | https://www.youtube.com/watch?v=3oIcJBiynvw | Metadata returned HTTP 200 with resolutions from 144p through 1080p. MP4 and MP3 downloads returned HTTP 200 with valid file signatures. |
| Facebook | https://www.facebook.com/NASA/videos/3009630156042088/ | Metadata returned HTTP 200 with 720p, 1080p and 1440p. |
| Instagram | https://www.instagram.com/reel/DggJ6HXJodo/ | Metadata returned HTTP 200 with 1280p. |
| Invalid URL | https://example.com/video | Rejected with HTTP 400. |

The YouTube MP4 and MP3 transfer test used the NASA video listed above. Facebook and Instagram file transfers were not tested. Platform access can change.

The original HTML's configured API returned HTTP 502 for the tested links. Velo uses its own local API and requires the setup step described in README.md.

## Icon update

All seven SVG routes returned HTTP 200 with the SVG content type. The icon row was visually checked in a browser. A Vimeo metadata test returned a sign-in requirement for the tested link. TikTok, X and Pinterest transfers have not been verified.

## Source, title and speed update

- YouTube metadata returned the video title and available resolutions. A second request for the same link took 10 ms in the local API test.
- Internet Archive's Cops (1922) returned its film title and 480p and 300p options. The repeat request took 8 ms.
- Dailymotion and TikTok metadata requests succeeded. The tested TikTok item had no source caption or distinct title.
- The tested Reddit link required authentication. Other new platforms and film transfers remain unverified.
- A cached YouTube MP4 transfer succeeded. Static asset revalidation returned HTTP 304.
- Run `node --test metadata.test.mjs` to check title selection and caption fallback.
