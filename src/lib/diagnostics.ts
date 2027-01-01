export type Diagnostic = {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  file?: string;
  field?: string;
  ref?: string;
  line?: number;
  suggestion?: string;
};

export function formatDiagnostics(diagnostics: Diagnostic[]): string {
  const errors = diagnostics.filter((item) => item.severity === 'error');
  const warnings = diagnostics.filter((item) => item.severity === 'warning');
  const lines: string[] = [];

  if (errors.length > 0) {
    lines.push(`发现 ${errors.length} 个错误：`);
    for (const item of errors) lines.push(formatOne(item));
  }
  if (warnings.length > 0) {
    lines.push(`发现 ${warnings.length} 个警告：`);
    for (const item of warnings) lines.push(formatOne(item));
  }
  if (lines.length === 0) lines.push('校验通过，没有问题。');
  return lines.join('\n');
}

function formatOne(item: Diagnostic): string {
  const location = [item.file, item.line].filter((part) => part !== undefined).join(':');
  const field = item.field ? ` [${item.field}]` : '';
  const ref = item.ref ? `（引用：${item.ref}）` : '';
  const suggestion = item.suggestion ? `\n    建议：${item.suggestion}` : '';
  return `${item.severity === 'error' ? 'ERROR' : 'WARN'} ${item.code} ${location}${field} ${item.message}${ref}${suggestion}`;
}

export class SiteValidationError extends Error {
  diagnostics: Diagnostic[];

  constructor(diagnostics: Diagnostic[]) {
    super(formatDiagnostics(diagnostics));
    this.name = 'SiteValidationError';
    this.diagnostics = diagnostics;
  }
}
