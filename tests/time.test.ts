import { describe, expect, it } from 'vitest';
import {
  formatSiteDateTime,
  parseDurationMinutes,
  parseSiteDateTime,
} from '../src/lib/time';

describe('site time', () => {
  it('honors an explicit offset', () => {
    expect(parseSiteDateTime('2027-03-01T14:00:00+08:00', 'Asia/Shanghai').toISOString()).toBe(
      '2027-03-01T06:00:00.000Z',
    );
  });

  it('interprets local timestamps in the site timezone by default', () => {
    expect(parseSiteDateTime('2027-03-01 14:00', 'Asia/Shanghai').toISOString()).toBe(
      '2027-03-01T06:00:00.000Z',
    );
    expect(parseSiteDateTime('2027-03-01', 'Asia/Shanghai').toISOString()).toBe(
      '2027-02-28T16:00:00.000Z',
    );
  });

  it('formats in the site timezone', () => {
    expect(formatSiteDateTime('2027-03-01T14:00:00+08:00', 'Asia/Shanghai')).toContain('2027');
  });

  it('accepts fractional seconds and explicit offsets', () => {
    expect(parseSiteDateTime('2027-03-01T14:00:00.000', 'Asia/Shanghai').toISOString()).toBe(
      '2027-03-01T06:00:00.000Z',
    );
    expect(
      parseSiteDateTime('2027-03-01T14:00:00.123+08:00', 'Asia/Shanghai').toISOString(),
    ).toBe('2027-03-01T06:00:00.123Z');
    expect(parseSiteDateTime('2027-03-01T14:00:00Z', 'Asia/Shanghai').toISOString()).toBe(
      '2027-03-01T14:00:00.000Z',
    );
  });

  it('keeps fractional seconds on local timestamps without shifting the clock', () => {
    expect(parseSiteDateTime('2027-03-01 14:00:59.999', 'Asia/Shanghai').toISOString()).toBe(
      '2027-03-01T06:00:59.999Z',
    );
    expect(parseSiteDateTime('2027-03-01 14:00:00.123', 'Asia/Shanghai').toISOString()).toBe(
      '2027-03-01T06:00:00.123Z',
    );
    expect(parseSiteDateTime('2027-03-01 23:59:59.999', 'Asia/Shanghai').toISOString()).toBe(
      '2027-03-01T15:59:59.999Z',
    );
  });

  it('rejects out-of-range calendar and clock components', () => {
    expect(() => parseSiteDateTime('2027-02-30 10:00', 'Asia/Shanghai')).toThrow();
    expect(() => parseSiteDateTime('2027-13-01 10:00', 'Asia/Shanghai')).toThrow();
    expect(() => parseSiteDateTime('2027-03-01 25:61', 'Asia/Shanghai')).toThrow();
    expect(() =>
      parseSiteDateTime('2027-02-30T10:00:00+08:00', 'Asia/Shanghai'),
    ).toThrow();
  });

  it('resolves DST transitions using the offset at the resulting instant', () => {
    expect(
      parseSiteDateTime('2027-03-14 03:30', 'America/New_York').toISOString(),
    ).toBe('2027-03-14T07:30:00.000Z');
  });

  it('rejects local times that fall inside a DST spring-forward gap', () => {
    // 02:30 does not exist in America/New_York on spring-forward day.
    expect(() => parseSiteDateTime('2027-03-14 02:30', 'America/New_York')).toThrow(
      /DST 跳变中不存在/,
    );
    expect(() => parseSiteDateTime('2027-03-14 02:30', 'America/New_York')).toThrow(
      /America\/New_York/,
    );
  });

  it('resolves ambiguous fall-back times to the earlier instant', () => {
    // 01:30 occurs twice on fall-back day; the earlier occurrence is chosen
    // regardless of whether the zone's offset is negative (New York) or
    // positive (London).
    expect(
      parseSiteDateTime('2027-11-07 01:30', 'America/New_York').toISOString(),
    ).toBe('2027-11-07T05:30:00.000Z');
    expect(
      parseSiteDateTime('2027-10-31 01:30', 'Europe/London').toISOString(),
    ).toBe('2027-10-31T00:30:00.000Z');
  });

  it('parses human-readable durations', () => {
    expect(parseDurationMinutes('2 小时')).toBe(120);
    expect(parseDurationMinutes('1.5 小时')).toBe(90);
    expect(parseDurationMinutes('90 分钟')).toBe(90);
    expect(parseDurationMinutes('1 小时 30 分钟')).toBe(90);
    expect(parseDurationMinutes('2 小时半')).toBe(150);
    expect(parseDurationMinutes('1h30m')).toBe(90);
    expect(parseDurationMinutes('2h')).toBe(120);
    expect(parseDurationMinutes('两个钟头')).toBeUndefined();
  });
});
