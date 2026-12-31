import { mkdtemp, rm, stat } from 'node:fs/promises';
import { createWriteStream, createReadStream } from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const mediaTargets = Object.freeze({
  mp3: ['-vn','-c:a','libmp3lame','-q:a','3'],
  wav: ['-vn','-c:a','pcm_s16le'],
  flac: ['-vn','-c:a','flac'],
  ogg: ['-vn','-c:a','libvorbis','-q:a','5'],
  m4a: ['-vn','-c:a','aac','-b:a','192k'],
  aac: ['-vn','-c:a','aac','-b:a','192k'],
  mp4: ['-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart'],
  webm: ['-c:v','libvpx-vp9','-deadline','realtime','-cpu-used','6','-c:a','libopus'],
  mkv: ['-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac'],
  mov: ['-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-c:a','aac'],
  gif: ['-an','-vf','fps=12,scale=480:-1:flags=lanczos']
});
export async function convertMedia(req, res, target, ffmpeg) {
  if (!Object.hasOwn(mediaTargets, target)) throw Error('Unsupported output format.');
  const limit = 32 * 1024 * 1024;
  if (Number(req.headers['content-length']) > limit) throw Error('File exceeds the 32 MB limit.');
  const dir = await mkdtemp(path.join(tmpdir(), 'velo-convert-'));
  const input = path.join(dir, 'input');
  const output = path.join(dir, 'converted.' + target);
  try {
    let size = 0;
    const limiter = new Transform({ transform(chunk, encoding, callback) {
      size += chunk.length;
      callback(size > limit ? Error('File exceeds the 32 MB limit.') : null, chunk);
    }});
    await pipeline(req, limiter, createWriteStream(input));
    if (!size) throw Error('Choose a nonempty file.');
    await new Promise((resolve, reject) => {
      const args = ['-nostdin','-hide_banner','-loglevel','error','-y','-threads','2',
        '-protocol_whitelist','file,pipe','-format_whitelist',
        'mov,matroska,webm,mp3,wav,flac,ogg,aac,avi,mpeg,mpegts,asf',
        '-i',input,'-map','0:v:0?','-map','0:a:0?','-sn','-dn',
        ...mediaTargets[target],'-threads','2','-t','600','-fs','104857600',output];
      const child = spawn(ffmpeg, args, { windowsHide: true, stdio: ['ignore','ignore','pipe'] });
      let err = '';
      const timer = setTimeout(() => { child.kill(); reject(Error('Conversion timed out.')); }, 180000);
      child.stderr.on('data', b => { err = (err + b.toString()).slice(-1000); });
      child.on('error', e => { clearTimeout(timer); reject(e); });
      child.on('close', code => {
        clearTimeout(timer);
        if (code === 0) resolve();
        else reject(Error('Could not convert this file to the selected format. Check that it contains the required audio or video.'));
      });
    });
    const info = await stat(output);
    if (!info.size) throw Error('Conversion produced an empty file.');
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': info.size,
      'Content-Disposition': 'attachment; filename="converted.' + target + '"', 'Cache-Control': 'no-store' });
    await pipeline(createReadStream(output), res);
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
}
