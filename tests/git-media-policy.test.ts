import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  findBlockedMedia,
  formatBlockedMessage,
  isAllowedMedia,
  isMediaFile,
  parseAllowlist,
} from '../scripts/check-staged-media';

const rules = parseAllowlist(readFileSync('.gitallowed', 'utf8'));

describe('pre-commit media policy', () => {
  it('allows the configured compressed formats and explicitly listed files', () => {
    expect(
      findBlockedMedia(
        [
          'src/site/content/assets/brand/og.png',
          'tests/fixtures/site/clubs/photography/content/assets/shared/default-cover.png',
          'src/clubs/example/content/assets/cover.webp',
          'src/clubs/example/content/assets/clip.webm',
          'src/clubs/example/content/assets/anim.gif',
          'src/clubs/example/content/assets/photo.avif',
          'src/clubs/example/content/assets/logo.svg',
          'docs/ASSET_GUIDE.md',
          'src/lib/site-url.ts',
        ],
        rules,
      ),
    ).toEqual([]);
  });

  it('rejects raw image and video formats, including uppercase extensions', () => {
    const staged = [
      'cover.png',
      'photo.JPG',
      'scan.jpeg',
      'photo.heic',
      'clip.mp4',
      'clip.mov',
      'clip.avi',
      'clip.mkv',
      'sticker.gif',
      'image.WEBP',
    ];

    expect(findBlockedMedia(staged, rules)).toEqual(staged.slice(0, 8));
  });

  it('matches path exceptions exactly and keeps media detection scoped', () => {
    expect(isAllowedMedia('src/site/content/assets/brand/og.png', rules)).toBe(true);
    expect(isAllowedMedia('src/site/content/assets/brand/OG.png', rules)).toBe(false);
    expect(isAllowedMedia('copy/src/site/content/assets/brand/og.png', rules)).toBe(false);
    expect(isMediaFile('src/lib/site-url.ts')).toBe(false);
  });

  it('moves the demo-club media exceptions to the test fixtures instead of the site tree', () => {
    const fixtures = 'tests/fixtures/site/clubs';
    const roboticsCover = `${fixtures}/robotics/content/assets/entries/open-day/cover.png`;
    expect(isAllowedMedia(roboticsCover, rules)).toBe(true);
    expect(
      isAllowedMedia(`${fixtures}/photography/content/assets/shared/default-cover.png`, rules),
    ).toBe(true);
    // The site tree no longer contains demo clubs, so the old paths must not be
    // kept as allowlisted exceptions.
    expect(
      isAllowedMedia('src/clubs/robotics/content/assets/entries/open-day/cover.png', rules),
    ).toBe(false);
    expect([...rules.paths].filter((path) => path.startsWith('src/clubs/'))).toEqual([]);
  });

  it('keeps every media file currently tracked by the repository allowlisted', () => {
    const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
      .split('\0')
      .filter(Boolean);
    const media = tracked.filter(isMediaFile);

    expect(media.length).toBeGreaterThan(0);
    expect(findBlockedMedia(media, rules)).toEqual([]);
  });

  it('tells the operator how to transcode blocked files', () => {
    const message = formatBlockedMessage(['assets/cover.png', 'assets/clip.mp4'], rules);

    expect(message).toContain('提交被拒绝');
    expect(message).toContain('assets/cover.png');
    expect(message).toContain('assets/clip.mp4');
    expect(message).toContain('magick assets/cover.png');
    expect(message).toContain('assets/cover.webp');
    expect(message).toContain('ffmpeg -i assets/clip.mp4');
    expect(message).toContain('assets/clip.webm');
    expect(message).toContain('.gitallowed');
  });
});
