import type { Plugin } from 'vite';

/** Static markup leaves out what antd's Modal shows. */
export const inlineModal: Plugin = {
  name: 'inline-modal',
  enforce: 'pre',
  transform: (code, id) => (id.endsWith('/common/ModGallery.tsx')
    ? `${code.replace(/\bModal, /, '')}\nfunction Modal({ title, children, footer }: Record<string, ReactNode>) { return <div data-gallery>{title}{children}{footer}</div> }`
    : undefined),
};
