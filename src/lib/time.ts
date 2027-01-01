const LOCAL_DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?)?$/;
const OFFSET_DATE_TIME =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?([zZ]|[+-]\d{2}:\d{2})$/;

function timeZoneOffsetMinutes(date: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = Object.fromEntries(
    formatter
      .formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return (asUtc - date.getTime()) / 60000;
}

function fractionToMilliseconds(fraction: string | undefined): number {
  if (!fraction) return 0;
  return Number(`${fraction}000`.slice(0, 3));
}

/**
 * Build a UTC date from calendar components and reject out-of-range values.
 * Date.UTC silently rolls over (Feb 30 -> Mar 2), so round-trip the components
 * to make invalid inputs fail preflight instead of becoming different dates.
 */
function utcFromComponents(
  value: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  millisecond: number,
): Date {
  if (year < 1000 || year > 9999) {
    throw new Error(`无法解析时间 "${value}"：年份必须在 1000-9999 之间`);
  }
  const date = new Date(
    Date.UTC(year, month - 1, day, hour, minute, second, millisecond),
  );
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    date.getUTCHours() !== hour ||
    date.getUTCMinutes() !== minute ||
    date.getUTCSeconds() !== second ||
    date.getUTCMilliseconds() !== millisecond
  ) {
    throw new Error(
      `无法解析时间 "${value}"：日期或时间分量超出范围（月 01-12、日 01-31、时 00-23、分/秒 00-59）`,
    );
  }
  return date;
}

/**
 * Interpret a wall-clock timestamp in a timezone. The initial guess uses the
 * offset at the UTC-equivalent instant, then re-resolves the offset at the
 * resulting instant so DST transitions get the correct local offset.
 */
function zonedTimeToUtc(localAsUtc: number, timeZone: string): Date {
  let offset = timeZoneOffsetMinutes(new Date(localAsUtc), timeZone);
  let candidate = new Date(localAsUtc - offset * 60000);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const nextOffset = timeZoneOffsetMinutes(candidate, timeZone);
    if (nextOffset === offset) break;
    offset = nextOffset;
    candidate = new Date(localAsUtc - offset * 60000);
  }
  return candidate;
}

/**
 * Parse an ISO-like timestamp. Values with an explicit offset/Z are used as-is;
 * local values are interpreted in the site timezone (default Asia/Shanghai).
 * Calendar components are validated; fractional seconds up to 9 digits are
 * accepted.
 */
export function parseSiteDateTime(value: string, timeZone: string): Date {
  const raw = value.trim();
  if (!raw) throw new Error('时间不能为空');

  const offsetMatch = OFFSET_DATE_TIME.exec(raw);
  if (offsetMatch) {
    const [, year, month, day, hour, minute, second = '00', fraction, offset] = offsetMatch;
    const local = utcFromComponents(
      value,
      Number(year),
      Number(month),
      Number(day),
      Number(hour),
      Number(minute),
      Number(second),
      fractionToMilliseconds(fraction),
    );

    let offsetMinutes = 0;
    if (offset !== 'Z' && offset !== 'z') {
      const sign = offset.startsWith('-') ? -1 : 1;
      const offsetHours = Number(offset.slice(1, 3));
      const offsetMins = Number(offset.slice(4, 6));
      if (offsetHours > 23 || offsetMins > 59) {
        throw new Error(`无法解析时间 "${value}"：时区偏移超出范围`);
      }
      offsetMinutes = sign * (offsetHours * 60 + offsetMins);
    }
    return new Date(local.getTime() - offsetMinutes * 60000);
  }

  const localMatch = LOCAL_DATE_TIME.exec(raw);
  if (!localMatch) {
    throw new Error(
      `无法解析时间 "${value}"，应为 ISO 8601（可带 Z 或 ±HH:MM 偏移）或 YYYY-MM-DD HH:mm`,
    );
  }
  const [, year, month, day, hour = '00', minute = '00', second = '00', fraction] = localMatch;
  const local = utcFromComponents(
    value,
    Number(year),
    Number(month),
    Number(day),
    Number(hour),
    Number(minute),
    Number(second),
    fractionToMilliseconds(fraction),
  );
  return zonedTimeToUtc(local.getTime(), timeZone);
}

export function formatSiteDateTime(
  value: string,
  timeZone: string,
  options: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  },
): string {
  const instant = parseSiteDateTime(value, timeZone);
  return new Intl.DateTimeFormat('zh-CN', { ...options, timeZone }).format(instant);
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

const DURATION_HOURS = /^(\d+(?:\.\d+)?)\s*(?:小时|时|hrs?|h)$/i;
const DURATION_MINUTES = /^(\d+(?:\.\d+)?)\s*(?:分钟|分|mins?|m)$/i;
const DURATION_HOURS_AND_MINUTES =
  /^(\d+(?:\.\d+)?)\s*(?:小时|时|hrs?|h)\s*(\d+(?:\.\d+)?)\s*(?:分钟|分|mins?|m)$/i;
const DURATION_HOURS_AND_HALF = /^(\d+)\s*(?:小时|时|hrs?|h)\s*半$/;

/**
 * Parse a human duration used by the optional `duration` display field.
 * Accepted examples: `2 小时`, `1.5 小时`, `90 分钟`, `1 小时 30 分钟`,
 * `2 小时半`, `2h`, `90m`, `1h30m`. Returns minutes, or undefined when the
 * value is not a recognized duration.
 */
export function parseDurationMinutes(value: string): number | undefined {
  const raw = value.trim();
  if (!raw) return undefined;

  const hoursAndMinutes = DURATION_HOURS_AND_MINUTES.exec(raw);
  if (hoursAndMinutes) {
    return Number(hoursAndMinutes[1]) * 60 + Number(hoursAndMinutes[2]);
  }

  const hoursAndHalf = DURATION_HOURS_AND_HALF.exec(raw);
  if (hoursAndHalf) {
    return Number(hoursAndHalf[1]) * 60 + 30;
  }

  const hours = DURATION_HOURS.exec(raw);
  if (hours) return Number(hours[1]) * 60;

  const minutes = DURATION_MINUTES.exec(raw);
  if (minutes) return Number(minutes[1]);

  return undefined;
}
