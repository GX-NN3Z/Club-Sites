import { createComponent, renderComponent } from 'astro/runtime/server/index.js';
import type { AstroComponentFactory } from 'astro/runtime/server/index.js';
import {
  componentNames,
  type BoundComponents,
  type ComponentContentContracts,
  type ComponentName,
} from '../schemas/component-props';
import { imageRefSchema, type ImageRef, type ResolvedImage, type AssetResolverPort } from '../schemas/assets';
import { linkTargetSchema, type LinkResolverPort } from '../schemas/links';

export type BindComponentsArgs = {
  components: Partial<Record<ComponentName, AstroComponentFactory>> & Record<string, AstroComponentFactory>;
  assets: AssetResolverPort;
  urls: LinkResolverPort;
};

function resolveDeep(value: unknown, args: BindComponentsArgs): unknown {
  if (typeof value !== 'object' || value === null) return value;

  if (Array.isArray(value)) {
    return value.map((item) => resolveDeep(item, args));
  }

  // Already resolved by the assembly (summary/list data) or a resolved URL.
  if ((value as { kind?: unknown }).kind === 'image') return value;

  const image = imageRefSchema.safeParse(value);
  if (image.success) {
    return args.assets.resolveImage(image.data);
  }

  const link = linkTargetSchema.safeParse(value);
  if (link.success) {
    return args.urls.resolve(link.data);
  }

  const output: Record<string, unknown> = Object.create(null);
  for (const [key, nested] of Object.entries(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    Object.defineProperty(output, key, {
      value: resolveDeep(nested, args),
      enumerable: true,
      configurable: true,
      writable: true,
    });
  }
  return output;
}

function wrapImage(
  pure: AstroComponentFactory,
  args: BindComponentsArgs,
): AstroComponentFactory {
  const factory = ((result: any, props: any, slots: any) => {
    const ref: ImageRef = {
      src: String(props.src ?? ''),
      alt: String(props.alt ?? ''),
      caption: props.caption,
      width: props.width,
      height: props.height,
    };
    const image: ResolvedImage = args.assets.resolveImage(ref);
    return renderComponent(result, 'Image', pure, { image, caption: props.caption }, slots);
  }) as any;
  return createComponent(factory);
}

function wrapGeneric(
  name: string,
  pure: AstroComponentFactory,
  args: BindComponentsArgs,
): AstroComponentFactory {
  const factory = ((result: any, props: any, slots: any) => {
    const resolved = resolveDeep(props, args) as Record<string, unknown>;
    return renderComponent(result, name, pure, resolved, slots);
  }) as any;
  return createComponent(factory);
}

/**
 * Build the content-facing component table for one page. The table resolves
 * ImageRef/LinkTarget props before calling the pure (resolved-props) components.
 * Templates and MDX receive the same table.
 */
export function bindComponents(args: BindComponentsArgs): BoundComponents {
  const entries: [ComponentName, (props: any) => unknown][] = [];

  for (const name of componentNames) {
    const pure = args.components[name];
    if (!pure) {
      throw new Error(`组件表缺少全站组件 "${name}"；请先运行 generate:registry`);
    }
    const bound = name === 'Image' ? wrapImage(pure, args) : wrapGeneric(name, pure, args);
    entries.push([name, bound as unknown as (props: any) => unknown]);
  }

  return Object.fromEntries(entries) as BoundComponents;
}

export function componentsFromMap(
  map: Record<string, AstroComponentFactory>,
): Partial<Record<ComponentName, AstroComponentFactory>> &
  Record<string, AstroComponentFactory> {
  return map;
}

export type { ComponentContentContracts };
