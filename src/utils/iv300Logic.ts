export interface WorkbenchConfig {
  encoder: 'NVIDIA NVENC' | 'CPU x264';
  preset: 'Fast' | 'Balanced' | 'Best';
  quality: number;
  scaleMode: 'Max 1080p' | 'Always 1080p';
  tonemapHdr: boolean;
  deinterlace: boolean;
  sharpen: boolean;
  audioMode: 'Keep original' | 'Convert' | 'Convert and keep the original';
  audioFormat: 'Dolby Digital' | 'Dolby Digital Plus' | 'DTS';
  audioBitrate: 'Standard' | 'Maximum';
  upmixStereo: boolean;
  upmixMode: 'Off' | 'Cinema 5.1' | 'Ambient Wide';
  dialogueBoost: 'Off' | '+3 dB' | '+6 dB';
  nightMode: boolean;
  bassBoost: boolean;
  audioDelayMs: number;
  subtitleMode: 'Keep + Add external' | 'Burn in';
  plexLayout: boolean;
  srcWidth: number;
  srcHeight: number;
  srcFps: number;
  srcHdr: boolean;
}

export const DEFAULT_CONFIG: WorkbenchConfig = {
  encoder: 'NVIDIA NVENC',
  preset: 'Balanced',
  quality: 20,
  scaleMode: 'Max 1080p',
  tonemapHdr: true,
  deinterlace: false,
  sharpen: false,
  audioMode: 'Convert',
  audioFormat: 'Dolby Digital',
  audioBitrate: 'Standard',
  upmixStereo: false,
  upmixMode: 'Off',
  dialogueBoost: 'Off',
  nightMode: false,
  bassBoost: false,
  audioDelayMs: 0,
  subtitleMode: 'Keep + Add external',
  plexLayout: true,
  srcWidth: 3840,
  srcHeight: 1600,
  srcFps: 23.976,
  srcHdr: true,
};

const JUNK_TOKEN_RE = /^(?:480[pi]|576[pi]|720[pi]|1080[pi]|2160[pi]|4320[pi]|4k|8k|uhd|fhd|hd|bluray|blu-ray|bdrip|brrip|bdremux|remux|web-?dl|webrip|web|hdrip|dvdrip|hdtv|pdtv|sdtv|tvrip|cam|ts|telesync|x265|h\.?265|hevc|x264|h\.?264|avc|xvid|divx|mpeg2|vc-?1|vp9|av1|10bit|10-bit|8bit|8-bit|hi10p?|hdr|hdr10|hdr10\+|hlg|dv|dovi|dolby\.?vision|sdr|3d|hsbs|hou|ddp\d?(?:\.\d)?|dd\+?\d?(?:\.\d)?|e-?ac-?3|ac-?3|dolby|dts-?hd(?:\.?ma|\.?hra)?|dts-?x|dts-?ma|dts|truehd|atmos|aac\d?(?:\.\d)?|flac|opus|mp3|lpcm|pcm|vorbis|7\.1|5\.1|2\.0|2\.1|ch|amzn|nf|netflix|dsnp|atvp|hmax|pmtp|hulu|pcok|stan|crav|it|proper|repack|rerip|real|extended|unrated|theatrical|internal|multi|dual|hybrid|imax|subbed|dubbed|criterion|dc|dir\.?cut|directors\.?cut|uncut|remastered|open\.?matte|yts|yify|rarbg|fgt|sparks|geckos|rovers|amiable|ntb|flux|cakes|successfulcrab|tigole|qxr|joy|lama|galaxyrg|pahe)$/i;
const DOTTED_PROTECT_RE = /\b([Hh]\.26[45]|(?:DDP?|AAC)\s?\d\.\d|[257]\.[01]|DTS[\.\-]HD(?:\.MA|\.HRA)?|WEB[\.\-]DL|Blu[\.\-]Ray|Dolby[\.\-]Vision|E[\.\-]AC[\.\-]?3|HDR10\+)\b/gi;
const RELEASE_GROUP_YEAR_RE = /^([(\[]?(?:19\d\d|20[0-3]\d)[)\]]?)-[A-Za-z0-9]{2,16}$/;
const YEAR_TOKEN_RE = /^[(\[]?(19\d\d|20[0-3]\d)[)\]]?$/;
const TV_EPISODE_RE = /(?:^|[\s._\-(\[])(?:[Ss](\d{1,2})[ ._-]?[Ee](\d{1,3})(?:[-Ee]+(\d{1,3}))?|(\d{1,2})[xX](\d{2,3})|[Ss]eason[ ._]?(\d{1,2})[ ._]+[Ee]pisode[ ._]?(\d{1,3}))(?=$|[\s._\-)\]])/i;

function sanitizeFilename(name: string): string {
  return name.replace(/[<>:"/\\|?*]/g, '').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '') || 'Untitled';
}

function tokenizeReleaseName(stem: string): string[] {
  let s = stem.replace(/\[([^\]]+)\]/g, (_, inner: string) =>
    /^(19\d\d|20[0-3]\d)$/.test(inner.trim()) ? ` ${inner.trim()} ` : ' '
  );
  s = s.replace(DOTTED_PROTECT_RE, (m) => m.replace(/\./g, '\x00'));
  s = s.replace(/[._]/g, ' ').replace(/\x00/g, '.');
  const out: string[] = [];
  for (const raw of s.split(/\s+/)) {
    const tok = raw.trim();
    if (!tok) continue;
    const ym = tok.match(RELEASE_GROUP_YEAR_RE);
    if (ym) {
      out.push(ym[1], 'x265');
      continue;
    }
    out.push(tok);
  }
  return out;
}

function cleanTitleTokens(tokens: string[]): string {
  const cleaned = tokens
    .map((t) => t.replace(/^[()\[\]{}.,-]+|[()\[\]{}.,-]+$/g, ''))
    .filter(Boolean);
  return sanitizeFilename(cleaned.join(' ').replace(/[\s\-]+$/, ''));
}

export interface ParsedMediaName {
  kind: 'movie' | 'tv';
  title: string;
  year: string | null;
  relativePath: string;
}

export function parsePlexMediaName(filename: string): ParsedMediaName {
  const dotIdx = filename.lastIndexOf('.');
  const stem = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;

  const tvMatch = stem.match(TV_EPISODE_RE);
  if (tvMatch && tvMatch.index !== undefined) {
    let season = 1;
    let ep = 1;
    let epEnd: number | null = null;
    if (tvMatch[1] !== undefined) {
      season = Number(tvMatch[1]);
      ep = Number(tvMatch[2]);
      epEnd = tvMatch[3] ? Number(tvMatch[3]) : null;
    } else if (tvMatch[4] !== undefined) {
      season = Number(tvMatch[4]);
      ep = Number(tvMatch[5]);
    } else {
      season = Number(tvMatch[6]);
      ep = Number(tvMatch[7]);
    }

    const prefix = stem.slice(0, tvMatch.index);
    const tokens = tokenizeReleaseName(prefix);
    let preJunk: string[] = [];
    for (const tok of tokens) {
      if (JUNK_TOKEN_RE.test(tok.replace(/^[()\[\]]+|[()\[\]]+$/g, ''))) break;
      preJunk.push(tok);
    }
    let year: string | null = null;
    if (preJunk.length >= 2) {
      for (let i = preJunk.length - 1; i >= 1; i--) {
        const ym = preJunk[i].match(YEAR_TOKEN_RE);
        if (ym) {
          year = ym[1];
          preJunk = [...preJunk.slice(0, i), ...preJunk.slice(i + 1)];
          break;
        }
      }
    }
    const show = cleanTitleTokens(preJunk) || 'Unknown Show';
    const showFolder = year ? `${show} (${year})` : show;
    const sStr = String(season).padStart(2, '0');
    const eStr = String(ep).padStart(2, '0');
    const epTag = epEnd && epEnd > ep ? `S${sStr}E${eStr}-E${String(epEnd).padStart(2, '0')}` : `S${sStr}E${eStr}`;
    return {
      kind: 'tv',
      title: show,
      year,
      relativePath: `IV300 Library/${showFolder}/Season ${sStr}/${showFolder} - ${epTag}.mkv`,
    };
  }

  const tokens = tokenizeReleaseName(stem);
  const preJunk: string[] = [];
  for (const tok of tokens) {
    const c = tok.replace(/^[()\[\]]+|[()\[\]]+$/g, '');
    if (JUNK_TOKEN_RE.test(c)) break;
    const parts = c.split(/[-+]/).filter(Boolean);
    if (parts.length >= 2 && parts.some((p) => JUNK_TOKEN_RE.test(p))) break;
    preJunk.push(tok);
  }

  let year: string | null = null;
  let yearIdx: number | null = null;
  for (let i = preJunk.length - 1; i >= 0; i--) {
    const ym = preJunk[i].match(YEAR_TOKEN_RE);
    if (ym) {
      const rem = preJunk.filter((t, j) => j !== i && t.replace(/[()\[\].,-]/g, '').length > 0);
      if (rem.length > 0) {
        year = ym[1];
        yearIdx = i;
        break;
      }
    }
  }

  const titleTokens = yearIdx !== null ? preJunk.slice(0, yearIdx) : preJunk;
  const title = cleanTitleTokens(titleTokens) || sanitizeFilename(stem);
  const folderStem = year ? `${title} (${year})` : title;
  return {
    kind: 'movie',
    title,
    year,
    relativePath: `IV300 Library/${folderStem}/${folderStem}.mkv`,
  };
}

export function computeTargetDimensions(
  srcW: number,
  srcH: number,
  mode: 'Max 1080p' | 'Always 1080p'
): { width: number; height: number; needsResize: boolean } {
  const safeW = Number.isFinite(srcW) && srcW > 0 ? Math.max(2, Math.floor(srcW)) : 1920;
  const safeH = Number.isFinite(srcH) && srcH > 0 ? Math.max(2, Math.floor(srcH)) : 1080;
  const roundEven = (v: number) => Math.max(2, Math.round(v / 2) * 2);
  if (mode === 'Max 1080p' && safeW <= 1920 && safeH <= 1080) {
    const ew = roundEven(safeW);
    const eh = roundEven(safeH);
    return { width: ew, height: eh, needsResize: ew !== safeW || eh !== safeH };
  }
  const scale = Math.min(1920 / safeW, 1080 / safeH);
  const width = Math.min(1920, roundEven(safeW * scale));
  const height = Math.min(1080, roundEven(safeH * scale));
  return { width, height, needsResize: width !== safeW || height !== safeH };
}

export interface PipelinePreview {
  name: 'GPU FAST PATH' | 'GPU' | 'GPU - SW DECODE' | 'CPU';
  available: boolean;
  reason?: string;
  command: string;
}

export function buildPipelinePreview(cfg: WorkbenchConfig): PipelinePreview[] {
  const { width, height, needsResize } = computeTargetDimensions(cfg.srcWidth, cfg.srcHeight, cfg.scaleMode);
  const level = cfg.srcFps > 30.05 ? '4.2' : '4.1';
  const nvPreset = cfg.preset === 'Fast' ? 'p2' : cfg.preset === 'Best' ? 'p6' : 'p4';
  const xPreset = cfg.preset === 'Fast' ? 'veryfast' : cfg.preset === 'Best' ? 'slow' : 'medium';

  const cpuFilters: string[] = [];
  if (cfg.deinterlace) cpuFilters.push('yadif=0:-1:0');
  if (needsResize) cpuFilters.push(`scale=${width}:${height}:flags=lanczos`);
  if (cfg.srcHdr && cfg.tonemapHdr) {
    cpuFilters.push(
      'zscale=tin=smpte2084:pin=bt2020:min=bt2020nc:t=linear:npl=100',
      'format=gbrpf32le',
      'zscale=p=bt709',
      'tonemap=tonemap=hable:desat=0',
      'zscale=t=bt709:m=bt709:r=tv'
    );
  }
  if (cfg.sharpen) cpuFilters.push('unsharp=5:5:0.45:5:5:0.0');
  if (cfg.subtitleMode === 'Burn in') cpuFilters.push('subtitles=burn.ass');
  cpuFilters.push('format=yuv420p');
  const cpuVf = cpuFilters.join(',');

  const effectiveUpmix = cfg.upmixMode !== 'Off' ? cfg.upmixMode : cfg.upmixStereo ? 'Cinema 5.1' : 'Off';
  const hasAudioDsp =
    effectiveUpmix !== 'Off' ||
    cfg.dialogueBoost !== 'Off' ||
    cfg.nightMode ||
    cfg.bassBoost ||
    cfg.audioDelayMs !== 0;

  const audioMap = (() => {
    if (cfg.audioMode === 'Keep original' && !hasAudioDsp && cfg.subtitleMode !== 'Burn in') {
      return '-map 0 -c copy';
    }
    const codec = cfg.audioFormat === 'Dolby Digital' ? 'ac3' : cfg.audioFormat === 'Dolby Digital Plus' ? 'eac3' : 'dca';
    const layout = codec === 'dca' ? '5.1(side)' : '5.1';
    const br51 = cfg.audioFormat === 'Dolby Digital'
      ? (cfg.audioBitrate === 'Maximum' ? '640k' : '448k')
      : cfg.audioFormat === 'Dolby Digital Plus'
      ? (cfg.audioBitrate === 'Maximum' ? '1024k' : '640k')
      : (cfg.audioBitrate === 'Maximum' ? '1536k' : '768k');
    const afChain: string[] = [];
    if (effectiveUpmix === 'Cinema 5.1') {
      afChain.push('pan=5.1(side)|FL=0.9*FL|FR=0.9*FR|FC=0.5*FL+0.5*FR|LFE=0.35*FL+0.35*FR|SL=0.55*FL-0.4*FR|SR=0.55*FR-0.4*FL');
    } else if (effectiveUpmix === 'Ambient Wide') {
      afChain.push(`surround=chl_out=${layout}:lfe_low=120:lfe_high=220`);
    }
    if (cfg.dialogueBoost !== 'Off') {
      afChain.push(`equalizer=f=1800:width_type=o:width=2.0:g=${cfg.dialogueBoost === '+6 dB' ? 6 : 3}`);
    }
    if (cfg.bassBoost) afChain.push('bass=g=3.5:f=90:w=0.6');
    if (cfg.nightMode) afChain.push('dynaudnorm=f=150:g=15:p=0.92:m=6.0');
    if (cfg.audioDelayMs > 0) afChain.push(`adelay=${cfg.audioDelayMs}:all=1`);
    else if (cfg.audioDelayMs < 0) afChain.push(`atrim=start=${(-cfg.audioDelayMs / 1000).toFixed(3)},asetpts=PTS-STARTPTS`);
    if (hasAudioDsp) afChain.push('alimiter=limit=0.95');
    const upmixAf = afChain.length > 0 ? ` -filter:a:0 "${afChain.join(',')}"` : '';
    const strict = codec === 'dca' ? ' -strict -2' : '';
    if (cfg.audioMode === 'Convert and keep the original') {
      return `-map 0:v:0 -map 0:a:0 -c:a:0 ${codec} -b:a:0 ${br51}${upmixAf} -disposition:a:0 default -map 0:a:0 -c:a:1 copy -disposition:a:1 0${strict}`;
    }
    return `-map 0:v:0 -map 0:a:0 -c:a:0 ${codec} -b:a:0 ${br51}${upmixAf}${strict}`;
  })();

  const fastBlocked = (cfg.srcHdr && cfg.tonemapHdr) || cfg.deinterlace || cfg.sharpen || cfg.subtitleMode === 'Burn in';
  const scaleCuda = needsResize
    ? `scale_cuda=${width}:${height}:format=nv12:interp_algo=lanczos`
    : 'scale_cuda=format=nv12:interp_algo=lanczos';
  const lookahead = cfg.preset !== 'Fast' ? ' -rc-lookahead 8' : '';
  const nvencFlags = `-c:v h264_nvenc -preset ${nvPreset} -rc vbr -cq ${cfg.quality} -b:v 0 -profile:v high -level:v ${level} -bf 2 -dpb_size 4${lookahead}`;
  const x264Flags = `-c:v libx264 -preset ${xPreset} -crf ${cfg.quality} -threads 6 -profile:v high -level:v ${level} -refs 4`;
  const x264FallbackFlags = `-c:v libx264 -preset ${xPreset} -crf ${Math.min(51, cfg.quality + 2)} -threads 6 -profile:v high -level:v ${level} -refs 4`;

  if (cfg.encoder === 'CPU x264') {
    return [
      {
        name: 'GPU',
        available: true,
        command: `ffmpeg -y -filter_threads 2 -hwaccel cuda -i input.mkv ${audioMap} -vf "${cpuVf}" ${x264Flags} -pix_fmt yuv420p -max_muxing_queue_size 1024 -f matroska output.mkv.part`,
      },
      {
        name: 'CPU',
        available: true,
        command: `ffmpeg -y -filter_threads 2 -i input.mkv ${audioMap} -vf "${cpuVf}" ${x264Flags} -pix_fmt yuv420p -max_muxing_queue_size 1024 -f matroska output.mkv.part`,
      },
    ];
  }

  return [
    {
      name: 'GPU FAST PATH',
      available: !fastBlocked,
      reason: fastBlocked ? 'Disabled when HDR tone-mapping or subtitle burn-in is active' : undefined,
      command: `ffmpeg -y -hwaccel cuda -hwaccel_output_format cuda -extra_hw_frames 3 -i input.mkv ${audioMap} -vf "${scaleCuda}" ${nvencFlags} -max_muxing_queue_size 1024 -f matroska output.mkv.part`,
    },
    {
      name: 'GPU',
      available: true,
      command: `ffmpeg -y -filter_threads 2 -hwaccel cuda -i input.mkv ${audioMap} -vf "${cpuVf}" ${nvencFlags} -pix_fmt yuv420p -max_muxing_queue_size 1024 -f matroska output.mkv.part`,
    },
    {
      name: 'GPU - SW DECODE',
      available: true,
      command: `ffmpeg -y -filter_threads 2 -threads 6 -i input.mkv ${audioMap} -vf "${cpuVf}" ${nvencFlags} -pix_fmt yuv420p -max_muxing_queue_size 1024 -f matroska output.mkv.part`,
    },
    {
      name: 'CPU',
      available: true,
      command: `ffmpeg -y -filter_threads 2 -i input.mkv ${audioMap} -vf "${cpuVf}" ${x264FallbackFlags} -pix_fmt yuv420p -max_muxing_queue_size 1024 -f matroska output.mkv.part`,
    },
  ];
}
