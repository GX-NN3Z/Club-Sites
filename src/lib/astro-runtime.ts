import { render } from 'astro:content';
import type { RenderContent } from './assemble-page';
import type { ContentHeading } from '../schemas/template-props';

export const renderContent: RenderContent = async (entry) => {
  const result = await render(entry as any);
  const headings: ContentHeading[] = (result.headings ?? []).map((heading: ContentHeading) => ({
    depth: heading.depth,
    slug: heading.slug,
    text: heading.text,
  }));
  return { Content: result.Content, headings };
};
