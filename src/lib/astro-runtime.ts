import { render } from 'astro:content';
import type { RenderContent } from './assemble-page';

export const renderContent: RenderContent = async (entry) => {
  const result = await render(entry as any);
  return { Content: result.Content };
};
