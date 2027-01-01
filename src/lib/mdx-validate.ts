import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMdx from 'remark-mdx';
import { visit } from 'unist-util-visit';
import {
  componentContentSchemas,
  isComponentName,
  type ComponentName,
} from '../schemas/component-props';
import { imageRefSchema, type ImageRef } from '../schemas/assets';
import { linkTargetSchema, type LinkTarget } from '../schemas/links';
import type { Diagnostic } from './diagnostics';

export type MdxValidationResult = {
  diagnostics: Diagnostic[];
  images: ImageRef[];
  links: LinkTarget[];
  components: ComponentName[];
};

const EXTERNAL_LINK = /^(https?:|mailto:)/i;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function collectRefs(
  value: unknown,
  images: ImageRef[],
  links: LinkTarget[],
): void {
  if (Array.isArray(value)) {
    for (const item of value) collectRefs(item, images, links);
    return;
  }
  if (!isPlainObject(value)) return;

  const image = imageRefSchema.safeParse(value);
  if (image.success) {
    images.push(image.data);
    return;
  }

  const link = linkTargetSchema.safeParse(value);
  if (link.success) {
    links.push(link.data);
    return;
  }

  for (const nested of Object.values(value)) {
    collectRefs(nested, images, links);
  }
}

/**
 * Evaluate only JSON-like ESTree literals. Anything that can execute (calls,
 * identifiers, member access, spreads, templates with expressions) is rejected.
 */
function literalFromEstree(node: any): { ok: true; value: unknown } | { ok: false; reason: string } {
  if (!node || typeof node !== 'object') return { ok: false, reason: '不是字面量' };

  switch (node.type) {
    case 'Literal':
      if (node.regex || node.bigint) return { ok: false, reason: '不支持正则或 bigint 字面量' };
      if (node.value === undefined) return { ok: false, reason: '空字面量' };
      return { ok: true, value: node.value };

    case 'TemplateLiteral':
      if (node.expressions?.length) return { ok: false, reason: '模板字符串不能包含表达式' };
      return { ok: true, value: node.quasis.map((quasi: any) => quasi.value.cooked).join('') };

    case 'UnaryExpression': {
      if ((node.operator === '-' || node.operator === '+') && node.argument?.type === 'Literal' && typeof node.argument.value === 'number') {
        return { ok: true, value: node.operator === '-' ? -node.argument.value : node.argument.value };
      }
      return { ok: false, reason: '只允许数字的正负号' };
    }

    case 'ArrayExpression': {
      const values: unknown[] = [];
      for (const element of node.elements ?? []) {
        if (!element || element.type === 'SpreadElement') {
          return { ok: false, reason: '数组不能有空位或展开' };
        }
        const parsed = literalFromEstree(element);
        if (!parsed.ok) return parsed;
        values.push(parsed.value);
      }
      return { ok: true, value: values };
    }

    case 'ObjectExpression': {
      const result: Record<string, unknown> = Object.create(null);
      for (const property of node.properties ?? []) {
        if (property.type !== 'Property' || property.kind !== 'init' || property.computed) {
          return { ok: false, reason: '对象只能包含静态键值' };
        }
        let key: string;
        if (property.key?.type === 'Identifier') key = property.key.name;
        else if (property.key?.type === 'Literal' && typeof property.key.value === 'string') key = property.key.value;
        else return { ok: false, reason: '对象键必须是标识符或字符串' };
        if (DANGEROUS_KEYS.has(key)) {
          return { ok: false, reason: `对象键 "${key}" 不允许` };
        }

        const parsed = literalFromEstree(property.value);
        if (!parsed.ok) return parsed;
        Object.defineProperty(result, key, {
          value: parsed.value,
          enumerable: true,
          configurable: true,
          writable: true,
        });
      }
      return { ok: true, value: result };
    }

    default:
      return { ok: false, reason: `不允许的表达式 ${String(node.type)}` };
  }
}

function attributeValue(attribute: any): { ok: true; value: unknown } | { ok: false; reason: string } {
  const value = attribute.value;
  if (value === null || value === undefined) return { ok: true, value: true };
  if (typeof value === 'string') return { ok: true, value };

  if (value.type === 'mdxJsxAttributeValueExpression') {
    const expression = value.data?.estree?.body?.[0]?.expression;
    if (!expression) return { ok: false, reason: '无法解析属性表达式' };
    return literalFromEstree(expression);
  }

  return { ok: false, reason: '不支持的属性值' };
}

export function validateMdx(
  source: string,
  options: { filePath: string; mdx?: boolean },
): MdxValidationResult {
  const { filePath, mdx = true } = options;
  const diagnostics: Diagnostic[] = [];
  const images: ImageRef[] = [];
  const links: LinkTarget[] = [];
  const components: ComponentName[] = [];
  let previousHeadingDepth: number | undefined;

  let tree: unknown;
  try {
    tree = mdx
      ? unified().use(remarkParse).use(remarkGfm).use(remarkMdx).parse(source)
      : unified().use(remarkParse).use(remarkGfm).parse(source);
  } catch (error) {
    diagnostics.push({
      severity: 'error',
      code: 'MDX_PARSE',
      message: `MDX 解析失败：${(error as Error).message}`,
      file: filePath,
    });
    return { diagnostics, images, links, components };
  }

  const add = (code: string, message: string, node: any, suggestion?: string) => {
    diagnostics.push({
      severity: 'error',
      code,
      message,
      file: filePath,
      line: node?.position?.start?.line,
      suggestion,
    });
  };

  visit(tree as any, (node: any) => {
    switch (node.type) {
      case 'mdxjsEsm':
        add('MDX_ESM', '正文禁止 import/export；组件由注入表提供。', node);
        break;
      case 'mdxFlowExpression':
      case 'mdxTextExpression':
        add('MDX_EXPRESSION', '正文禁止 JS 表达式；只能写 Markdown、组件标签和字面量 props。', node);
        break;
      case 'html':
        add('MDX_HTML', '正文禁止裸 HTML；请使用注入组件。', node);
        break;
      case 'image':
      case 'imageReference':
        add('MDX_IMAGE', '正文禁止裸 Markdown 图片；请使用 <Image> 或 <Gallery>。', node);
        break;
      case 'heading': {
        const depth = Number(node.depth);
        if (depth === 1) {
          add(
            'MDX_H1',
            '正文不能使用一级标题（#）；页面模板已提供唯一 h1，请从 ## 开始。',
            node,
          );
        }
        if (previousHeadingDepth === undefined) {
          if (depth > 2) {
            add(
              'MDX_HEADING_SKIP',
              `正文第一个标题不能是 h${depth}；请从 ## 开始。`,
              node,
            );
          }
        } else if (depth > previousHeadingDepth + 1) {
          add(
            'MDX_HEADING_SKIP',
            `正文标题层级不能跳级：h${previousHeadingDepth} 后不能直接出现 h${depth}。`,
            node,
          );
        }
        previousHeadingDepth = depth;
        break;
      }
      case 'link': {
        const url = String(node.url ?? '');
        if (!EXTERNAL_LINK.test(url)) {
          add(
            'MDX_LINK_INTERNAL',
            `正文内链不能写路径 "${url}"；请使用 <Link to={...}>。`,
            node,
          );
        }
        break;
      }
      case 'definition':
      case 'linkReference':
        add(
          'MDX_LINK_REFERENCE',
          '正文禁止引用式链接/链接定义；外链使用 inline 链接，站内使用 <Link to={...}>。',
          node,
        );
        break;
      case 'mdxJsxFlowElement':
      case 'mdxJsxTextElement': {
        const name = node.name;
        if (!name) {
          add('MDX_FRAGMENT', '不支持 <> 片段；请用明确的组件或 Markdown。', node);
          break;
        }
        if (!isComponentName(name)) {
          add('MDX_COMPONENT_UNKNOWN', `未知组件 <${name}>；可用组件：${Object.keys(componentContentSchemas).join(', ')}。`, node);
          break;
        }

        const props: Record<string, unknown> = Object.create(null);
        let propsValid = true;

        for (const attribute of node.attributes ?? []) {
          if (attribute.type !== 'mdxJsxAttribute') {
            add('MDX_PROP_SPREAD', '组件 props 不支持展开表达式。', node);
            propsValid = false;
            continue;
          }
          if (DANGEROUS_KEYS.has(attribute.name)) {
            add('MDX_PROP_DANGEROUS', `组件 <${name}> 的 prop "${attribute.name}" 不允许。`, node);
            propsValid = false;
            continue;
          }
          const parsed = attributeValue(attribute);
          if (!parsed.ok) {
            add(
              'MDX_PROP_NON_LITERAL',
              `组件 <${name}> 的 prop "${attribute.name}" 不是字面量：${parsed.reason}。`,
              node,
            );
            propsValid = false;
            continue;
          }
          Object.defineProperty(props, attribute.name, {
            value: parsed.value,
            enumerable: true,
            configurable: true,
            writable: true,
          });
        }

        if (!propsValid) break;

        const schema = componentContentSchemas[name];
        const result = schema.safeParse(props);
        if (!result.success) {
          for (const issue of result.error.issues) {
            const path = issue.path.length > 0 ? `.${issue.path.join('.')}` : '';
            add(
              'MDX_PROP_INVALID',
              `组件 <${name}> 的 props 不合法${path}：${issue.message}`,
              node,
            );
          }
          break;
        }

        if (name === 'Hero' && props.headingLevel !== 2) {
          add(
            'MDX_HERO_HEADING',
            '正文中的 <Hero> 必须显式设置 headingLevel={2}，页面唯一 h1 由模板提供。',
            node,
          );
          break;
        }

        components.push(name);
        collectRefs(result.data, images, links);
        break;
      }
      default:
        break;
    }
  });

  return { diagnostics, images, links, components };
}
